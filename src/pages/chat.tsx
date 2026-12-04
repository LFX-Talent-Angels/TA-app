import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import ReactMarkdown from 'react-markdown'
import { useLocation, useNavigate, useSearchParams } from 'react-router'
import { ArrowRight, Banknote, GitFork, Route, RotateCw, Search, Send, Square, Waypoints } from 'lucide-react'
import { api } from '@/api/client'
import type { ChatResponse, CommandInfo } from '@/api/types'
import { ChatOutput } from '@/components/chat-output'
import type { Candidate } from '@/components/disambiguation-picker'
import { ModelDialog } from '@/components/model-settings'
import { SuiteResults } from '@/components/suite-results'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useWorkspace } from '@/components/workspace'
import { useHealth } from '@/hooks/use-health'
import { suiteLabel } from '@/lib/suites'

interface Turn {
  id: number
  /** What was sent. */
  question: string
  /** What the user sees as their message. */
  shown: string
  status: 'pending' | 'done' | 'error'
  response?: ChatResponse
  error?: string
}

const EXAMPLES = [
  { icon: Search, title: 'chef', text: 'chef', blurb: 'One name, all five taxonomies, and a card with the published facts.' },
  { icon: ArrowRight, title: 'Compare two roles', text: 'compare web developer and software developer in ESCO', blurb: 'See how two occupations differ in one taxonomy.' },
  { icon: Banknote, title: 'Pay and outlook', text: 'what is the pay and outlook for software developers in BLS?', blurb: 'Median wage, projected growth and openings, with the source.' },
  { icon: Route, title: 'From one job to another', text: 'path from nurse to midwife in ESCO', blurb: 'The skill gap, the routes between them and a learning order.' },
  { icon: Waypoints, title: 'Map a skill', text: '/map object-oriented programming', blurb: 'What surrounds it in the graph, node by node.' },
  { icon: GitFork, title: 'What comes next', text: '/successors marketing principles', blurb: 'What a skill leads to, with the taxonomy’s word kept apart from ours.' },
]

const CHIPS = [
  { label: 'Map', template: '/map ' },
  { label: 'Path', template: 'path from ' },
  { label: 'What comes next', template: '/successors ' },
  { label: 'Market list', template: '/discover ' },
  { label: 'Tag', template: '/tag ' },
]

function Pending() {
  const [secs, setSecs] = useState(0)
  useEffect(() => {
    const t = setInterval(() => setSecs((s) => s + 1), 1000)
    return () => clearInterval(t)
  }, [])
  return (
    <div className="space-y-2">
      <div className="shimmer" aria-hidden />
      <p role="status" className="text-sm text-muted-foreground">
        Working{secs >= 4 ? `. Still going (${secs} s); some commands take a while` : '…'}
      </p>
    </div>
  )
}

function Usage({ r }: { r: ChatResponse }) {
  if (!r.usage) return null
  const g = r.usage.gen_ai as { calls?: number }
  const cost = r.usage.cost_usd as { total?: number }
  return (
    <details className="text-xs text-muted-foreground">
      <summary className="cursor-pointer select-none">Usage</summary>
      <p className="mt-1">
        {g.calls ?? 0} model calls {'·'} {r.usage.graph.queries} graph queries in {r.usage.graph.total_ms} ms
        {typeof cost.total === 'number' ? ` · cost $${cost.total.toFixed(4)}` : ''}
      </p>
    </details>
  )
}

/** Markdown from the server, drawn without raw HTML (react-markdown escapes it). */
function Markdown({ text }: { text: string }) {
  return (
    <div className="space-y-2 text-pretty leading-relaxed [&_code]:rounded [&_code]:bg-muted [&_code]:px-1 [&_ol]:list-decimal [&_ol]:pl-5 [&_ul]:list-disc [&_ul]:pl-5">
      <ReactMarkdown components={{ a: ({ href, children }) => <a href={href} target="_blank" rel="noreferrer" className="underline underline-offset-2">{children}</a> }}>{text}</ReactMarkdown>
    </div>
  )
}

function Answer({ turn, onPick, onSend, busy, last }: { turn: Turn; onPick: (c: Candidate) => void; onSend: (t: string) => void; busy: boolean; last: boolean }) {
  const { health } = useHealth()
  const r = turn.response
  const text = r?.text ?? ''
  // The model only wrote this text if one is configured and this turn actually called it.
  const modelWritten = r?.kind === 'chat' && (health?.llm_provider ?? 'none') !== 'none' && Number((r.usage?.gen_ai as { calls?: number } | undefined)?.calls ?? 0) > 0
  const label = r?.kind === 'command' ? null : modelWritten ? 'Written by the model' : 'From the graph'

  return (
    <div className="space-y-3 rounded-lg border bg-card p-4">
      {r?.capability && r.kind !== 'command' && (
        <ol aria-label="Steps taken" className="flex flex-wrap items-center gap-1">
          <li><Badge variant="outline">{r.capability}</Badge></li>
          {r.kind === 'capability' && <li className="flex items-center gap-1"><ArrowRight className="size-3 text-muted-foreground" aria-hidden /><Badge variant="outline">no model call</Badge></li>}
        </ol>
      )}
      <div>
        {label && <Badge variant={modelWritten ? 'secondary' : 'outline'} className="mb-1.5">{label}</Badge>}
        {text && <Markdown text={text} />}
      </div>
      {r?.output && <ChatOutput capability={r.capability} output={r.output} files={r.files} />}
      {r && r.results.length > 0 && <SuiteResults results={r.results} onPick={onPick} disabled={busy} />}
      {r && r.pending === 'choice' && <p className="text-xs text-muted-foreground">Pick by typing its number, as in the terminal.</p>}
      {last && r && r.pending === 'confirm' && (
        <div className="flex gap-2">
          <Button size="sm" onClick={() => onSend('yes')} disabled={busy}>Yes, start</Button>
          <Button size="sm" variant="outline" onClick={() => onSend('no')} disabled={busy}>No, cancel</Button>
        </div>
      )}
      {r && <Usage r={r} />}
    </div>
  )
}

function Landing({ onPick }: { onPick: (text: string) => void }) {
  return (
    <section aria-labelledby="promise" className="space-y-6">
      <div className="space-y-2">
        <h1 id="promise" className="text-balance text-3xl font-semibold md:text-4xl">Ask about any job or skill. Every answer cites its source.</h1>
        <p className="text-muted-foreground">Type <kbd className="rounded border bg-muted px-1.5 text-xs">/</kbd> for commands, or start with one of these.</p>
      </div>
      <ul aria-label="Examples" className="grid gap-2 sm:grid-cols-2">
        {EXAMPLES.map((e) => (
          <li key={e.text}>
            <button
              type="button"
              onClick={() => onPick(e.text)}
              className="flex h-full w-full flex-col items-start gap-1 rounded-lg border bg-card p-3 text-left hover:border-primary/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <span className="flex items-center gap-2 text-xs text-muted-foreground"><e.icon className="size-4 text-primary" aria-hidden />{e.title}</span>
              <span className="text-sm">{e.text}</span>
              <span className="text-xs text-muted-foreground">{e.blurb}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

function ChatView({ sessionId, initialDraft }: { sessionId: string | null; initialDraft: string }) {
  const navigate = useNavigate()
  const { refreshThreads, newChatVersion } = useWorkspace()
  const [turns, setTurns] = useState<Turn[]>([])
  const [draft, setDraft] = useState(initialDraft)
  const [loadingTurns, setLoadingTurns] = useState(false)
  const [dialog, setDialog] = useState<'login' | 'model_pick' | null>(null)
  const [cmds, setCmds] = useState<CommandInfo[]>([])
  const [active, setActive] = useState(0)
  const [dismissed, setDismissed] = useState(false)
  const nextId = useRef(1)
  const endRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const cmdsLoaded = useRef(false)
  /** The conversation whose turns are on screen. null means a new chat. */
  const shownFor = useRef<string | null>(null)
  const prefilled = useRef(initialDraft)
  const lastNewChat = useRef(newChatVersion)
  const activeSession = useRef<string | null>(sessionId)
  const busy = turns.some((t) => t.status === 'pending')

  // The URL decides which conversation is on screen.
  useEffect(() => {
    activeSession.current = sessionId
    if (shownFor.current === sessionId) return
    shownFor.current = sessionId
    if (sessionId === null) {
      setTurns([])
      return
    }
    let live = true
    setLoadingTurns(true)
    api.chatTurns(sessionId).then(
      (log) => {
        if (!live) return
        // Every turn, slash commands included, with its full reply so results draw again.
        setTurns(log.map((t) => ({ id: nextId.current++, question: t.text, shown: t.text, status: 'done' as const, response: t.response })))
        setLoadingTurns(false)
      },
      (e: unknown) => {
        if (!live) return
        setTurns([{ id: nextId.current++, question: '', shown: 'Reopen conversation', status: 'error', error: e instanceof Error ? e.message : 'Could not load the conversation.' }])
        setLoadingTurns(false)
      },
    )
    return () => { live = false }
  }, [sessionId])

  // A redirect or a link can bring a prefill with it; only a new chat takes it.
  useEffect(() => {
    if (initialDraft === prefilled.current) return
    prefilled.current = initialDraft
    if (sessionId === null) setDraft(initialDraft)
  }, [initialDraft, sessionId])

  // New chat while already on an empty conversation clears the composer.
  useEffect(() => {
    if (lastNewChat.current === newChatVersion) return
    lastNewChat.current = newChatVersion
    shownFor.current = null
    prefilled.current = ''
    setTurns([])
    setDraft('')
  }, [newChatVersion])

  // The slash-command list, fetched the first time a line starts with "/".
  useEffect(() => {
    if (!draft.startsWith('/') || cmdsLoaded.current) return
    cmdsLoaded.current = true
    api.chatCommands().then(setCmds, () => { cmdsLoaded.current = false })
  }, [draft])

  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }) }, [turns])

  const token = draft.startsWith('/') && !/\s/.test(draft) ? draft.slice(1).toLowerCase() : null
  const matches = token === null ? [] : cmds.filter((c) => c.name.startsWith(token))
  const popupOpen = matches.length > 0 && !dismissed
  const current = draft.startsWith('/') ? cmds.find((c) => c.name === draft.slice(1).split(/\s/)[0].toLowerCase()) : undefined

  const patch = (id: number, p: Partial<Turn>) => setTurns((cur) => cur.map((t) => (t.id === id ? { ...t, ...p } : t)))

  async function send(question: string, shown = question) {
    const id = nextId.current++
    setTurns((cur) => [...cur, { id, question, shown, status: 'pending' }])
    try {
      // A conversation exists before its first turn, so Stop has something to stop.
      let sid = activeSession.current
      if (!sid) {
        sid = (await api.createSession()).session_id
        activeSession.current = sid
        // The route change must not reload the turns we are about to draw.
        shownFor.current = sid
        void navigate(`/c/${encodeURIComponent(sid)}`, { replace: true })
      }
      const response = await api.chat({ text: question, session_id: sid })
      if (response.session_id !== sid) {
        sid = response.session_id
        activeSession.current = sid
        shownFor.current = sid
        void navigate(`/c/${encodeURIComponent(sid)}`, { replace: true })
      }
      patch(id, { status: 'done', response })
      refreshThreads()
      if (response.request) setDialog(response.request)
    } catch (e) {
      patch(id, { status: 'error', error: e instanceof Error ? e.message : 'Something went wrong.' })
    }
  }

  function stop() {
    const sid = activeSession.current
    if (sid) void api.cancelChat(sid).catch(() => undefined)
  }

  // Esc stops a running turn, like in the terminal.
  useEffect(() => {
    if (!busy) return
    const onKey = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape') stop() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  })

  function submit(e: FormEvent) {
    e.preventDefault()
    const q = draft.trim()
    if (!q || busy) return
    setDraft('')
    void send(q)
  }

  function prefill(text: string) {
    setDraft(text)
    setActive(0)
    setDismissed(false)
    inputRef.current?.focus()
  }

  function complete(c: CommandInfo) {
    setDraft(`/${c.name} `)
    setActive(0)
    setDismissed(false)
  }

  function keys(e: KeyboardEvent<HTMLInputElement>) {
    if (!popupOpen) return
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((i) => (i + (e.key === 'ArrowDown' ? 1 : matches.length - 1)) % matches.length)
    } else if (e.key === 'Tab' || (e.key === 'Enter' && token !== matches[active]?.name)) {
      e.preventDefault()
      complete(matches[active] ?? matches[0])
    } else if (e.key === 'Escape') {
      e.preventDefault()
      setDismissed(true)
    }
  }

  function retry(t: Turn) {
    setTurns((cur) => cur.filter((x) => x.id !== t.id))
    void send(t.question, t.shown)
  }

  const empty = turns.length === 0 && !loadingTurns

  return (
    <div className="flex flex-1 flex-col">
      <div role="log" aria-live="polite" aria-label="Conversation" className="flex-1 space-y-6">
        {loadingTurns && <p role="status" className="text-sm text-muted-foreground">Loading the conversation{'…'}</p>}
        {empty && sessionId === null && <Landing onPick={prefill} />}
        {empty && sessionId !== null && <p className="text-muted-foreground">This conversation is empty. Ask something below.</p>}
        {turns.map((t, i) => (
          <div key={t.id} className="msg-in space-y-2">
            <p className="ml-auto w-fit max-w-[85%] rounded-lg bg-primary px-3 py-2 text-sm text-primary-foreground">{t.shown}</p>
            {t.status === 'pending' && <Pending />}
            {t.status === 'error' && (
              <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-destructive/50 bg-destructive/5 p-3 text-sm">
                <span>{t.error}</span>
                {t.question && (
                  <Button size="sm" variant="outline" onClick={() => retry(t)} disabled={busy}>
                    <RotateCw aria-hidden /> Retry
                  </Button>
                )}
              </div>
            )}
            {t.status === 'done' && (
              <Answer
                turn={t}
                busy={busy}
                last={i === turns.length - 1}
                onSend={(x) => void send(x)}
                onPick={(c: Candidate) => void send(c.id, `${c.label} (${c.suite ? suiteLabel(c.suite) : c.kind})`)}
              />
            )}
          </div>
        ))}
        <div ref={endRef} />
      </div>

      <form onSubmit={submit} className="sticky bottom-0 z-10 -mx-5 mt-6 border-t bg-background/95 px-5 py-3 backdrop-blur">
        <div className="space-y-2">
          <ul aria-label="Command templates" className="flex flex-wrap gap-1.5">
            {CHIPS.map((c) => (
              <li key={c.label}>
                <Button type="button" size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => prefill(c.template)}>{c.label}</Button>
              </li>
            ))}
          </ul>
          <div className="relative flex gap-2">
            {popupOpen && (
              <ul id="slash-list" role="listbox" aria-label="Commands" className="absolute bottom-full left-0 mb-2 max-h-72 w-full max-w-xl overflow-auto rounded-lg border bg-popover p-1 shadow-md">
                {matches.map((c, i) => (
                  <li
                    key={c.name}
                    id={`slash-${c.name}`}
                    role="option"
                    aria-selected={i === active}
                    onMouseDown={(e) => { e.preventDefault(); complete(c) }}
                    className={`cursor-pointer rounded-md px-3 py-1.5 text-sm ${i === active ? 'bg-accent' : ''}`}
                  >
                    <span className="font-medium">/{c.name}</span> <span className="text-muted-foreground">{c.args}</span>
                    <span className="block text-xs text-muted-foreground">{c.description}</span>
                  </li>
                ))}
              </ul>
            )}
            <label htmlFor="ask" className="sr-only">Ask a question, or type / for commands</label>
            <Input
              id="ask"
              ref={inputRef}
              role="combobox"
              aria-expanded={popupOpen}
              aria-controls="slash-list"
              aria-autocomplete="list"
              aria-activedescendant={popupOpen && matches[active] ? `slash-${matches[active].name}` : undefined}
              value={draft}
              onChange={(e) => { setDraft(e.target.value); setActive(0); setDismissed(false) }}
              onKeyDown={keys}
              placeholder="Ask about a job or skill, or type / for commands…"
              autoComplete="off"
              spellCheck={false}
              maxLength={1000}
            />
            {busy ? (
              <Button type="button" variant="outline" onClick={stop}>
                <Square aria-hidden /> Stop
              </Button>
            ) : (
              <Button type="submit" disabled={!draft.trim()}>
                <Send aria-hidden /> Ask
              </Button>
            )}
          </div>
          {current && <p className="text-xs text-muted-foreground" data-testid="slash-hint"><code>/{current.name} {current.args}</code> {'—'} {current.description}</p>}
        </div>
      </form>

      <ModelDialog open={dialog !== null} onOpenChange={(o) => !o && setDialog(null)} title={dialog === 'model_pick' ? 'Pick a model' : 'Connect a model'} />
    </div>
  )
}

/** `/` is a new chat; `/c/:sessionId` is an existing one. One route, so a first turn does not remount it. */
export function Chat() {
  const { pathname } = useLocation()
  const [params] = useSearchParams()
  const match = /^\/c\/([^/]+)\/?$/.exec(pathname)
  return <ChatView sessionId={match ? decodeURIComponent(match[1]) : null} initialDraft={params.get('q') ?? ''} />
}
