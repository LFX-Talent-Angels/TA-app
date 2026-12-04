import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import ReactMarkdown from 'react-markdown'
import { useSearchParams } from 'react-router'
import { ArrowRight, Loader2, Plus, RotateCw, Send, Square, Trash2 } from 'lucide-react'
import { api } from '@/api/client'
import type { ChatResponse, CommandInfo } from '@/api/types'
import { ChatOutput } from '@/components/chat-output'
import type { Candidate } from '@/components/disambiguation-picker'
import { ModelDialog } from '@/components/model-settings'
import { SuiteResults } from '@/components/suite-results'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useProfiles } from '@/components/profile-gate'
import { ThreadList } from '@/components/thread-list'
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
  'chef',
  'compare web developer and software developer in ESCO',
  'what is the pay and outlook for software developers in BLS?',
  'path from nurse to midwife in ESCO',
]

function Pending() {
  const [secs, setSecs] = useState(0)
  useEffect(() => {
    const t = setInterval(() => setSecs((s) => s + 1), 1000)
    return () => clearInterval(t)
  }, [])
  return (
    <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
      <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />
      Working{secs >= 4 ? `. Still going (${secs} s); some commands take a while` : '…'}
    </p>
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

function ChatView({ onTurn }: { onTurn: () => void }) {
  const [params, setParams] = useSearchParams()
  const session = params.get('session')
  const [turns, setTurns] = useState<Turn[]>([])
  const [draft, setDraft] = useState(params.get('q') ?? '')
  const [confirmErase, setConfirmErase] = useState(false)
  const [eraseError, setEraseError] = useState<string | null>(null)
  const [dialog, setDialog] = useState<'login' | 'model_pick' | null>(null)
  const [cmds, setCmds] = useState<CommandInfo[]>([])
  const [active, setActive] = useState(0)
  const [dismissed, setDismissed] = useState(false)
  const nextId = useRef(1)
  const endRef = useRef<HTMLDivElement>(null)
  const cmdsLoaded = useRef(false)
  const busy = turns.some((t) => t.status === 'pending')

  // Reopen an existing session: load its turns once.
  useEffect(() => {
    if (!session) return
    let live = true
    api.chatTurns(session).then(
      (log) => {
        if (!live) return
        // Every turn, slash commands included, with its full reply so results draw again.
        setTurns((cur) => (cur.length ? cur : log.map((t) => ({ id: nextId.current++, question: t.text, shown: t.text, status: 'done', response: t.response }))))
      },
      (e: unknown) => {
        if (live) setTurns((cur) => (cur.length ? cur : [{ id: nextId.current++, question: '', shown: 'Reopen conversation', status: 'error', error: e instanceof Error ? e.message : 'Could not load the conversation.' }]))
      },
    )
    return () => { live = false }
    // Only on first mount: later session changes come from this page itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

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
      let sid = session
      if (!sid) {
        sid = (await api.createSession()).session_id
        setParams({ session: sid }, { replace: true })
      }
      const response = await api.chat({ text: question, session_id: sid })
      if (response.session_id !== sid) setParams({ session: response.session_id }, { replace: true })
      patch(id, { status: 'done', response })
      onTurn()
      if (response.request) setDialog(response.request)
    } catch (e) {
      patch(id, { status: 'error', error: e instanceof Error ? e.message : 'Something went wrong.' })
    }
  }

  function stop() {
    if (session) void api.cancelChat(session).catch(() => undefined)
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

  function reset() {
    setTurns([])
    setParams({}, { replace: true })
  }

  async function erase() {
    if (!session) return
    try {
      await api.eraseSession(session)
      setEraseError(null)
      setConfirmErase(false)
      reset()
      onTurn()
    } catch (e) {
      setEraseError(e instanceof Error ? e.message : 'Could not erase the conversation.')
    }
  }

  return (
    <div className="flex min-h-[calc(100svh-9rem)] flex-col">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-3xl font-semibold">Chat</h1>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={reset} disabled={busy || (!turns.length && !session)}>
            <Plus aria-hidden /> New conversation
          </Button>
          <Button variant="outline" size="sm" onClick={() => setConfirmErase(true)} disabled={!session || busy}>
            <Trash2 aria-hidden /> Erase
          </Button>
        </div>
      </header>

      <div className="mt-6 flex-1 space-y-6" role="log" aria-live="polite" aria-label="Conversation">
        {turns.length === 0 && (
          <div className="max-w-xl">
            <p className="text-muted-foreground">Ask about a job or skill, or type / for commands. Answers cite the taxonomy nodes they come from.</p>
            <ul className="mt-4 flex flex-wrap gap-2" aria-label="Example questions">
              {EXAMPLES.map((ex) => (
                <li key={ex}>
                  <Button variant="outline" size="sm" className="h-auto whitespace-normal py-1.5 text-left" onClick={() => void send(ex)}>
                    {ex}
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        )}
        {turns.map((t, i) => (
          <div key={t.id} className="space-y-2">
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

      <form onSubmit={submit} className="sticky bottom-0 mt-6 bg-background/95 py-3 backdrop-blur">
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
        {current && <p className="mt-1.5 text-xs text-muted-foreground" data-testid="slash-hint"><code>/{current.name} {current.args}</code> {'—'} {current.description}</p>}
      </form>

      <ModelDialog open={dialog !== null} onOpenChange={(o) => !o && setDialog(null)} title={dialog === 'model_pick' ? 'Pick a model' : 'Connect a model'} />

      <Dialog open={confirmErase} onOpenChange={setConfirmErase}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Erase this conversation?</DialogTitle>
            <DialogDescription>Its messages and saved files are deleted from the server. This cannot be undone.</DialogDescription>
          </DialogHeader>
          {eraseError && <p role="alert" className="text-sm text-destructive">{eraseError}</p>}
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmErase(false)}>Keep it</Button>
            <Button variant="destructive" onClick={() => void erase()}>Erase conversation</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

export function Chat() {
  const { mode } = useProfiles()
  const [params, setParams] = useSearchParams()
  const [openKey, setOpenKey] = useState(0)
  const [refresh, setRefresh] = useState(0)
  if (mode !== 'local') return <ChatView onTurn={() => undefined} />
  // Opening another conversation restarts the view, which loads that conversation's turns.
  const open = (id: string | null) => {
    setParams(id ? { session: id } : {}, { replace: true })
    setOpenKey((k) => k + 1)
  }
  return (
    <div className="grid gap-6 lg:grid-cols-[14rem_1fr]">
      <ThreadList current={params.get('session')} refresh={refresh} onOpen={open} />
      <ChatView key={openKey} onTurn={() => setRefresh((r) => r + 1)} />
    </div>
  )
}
