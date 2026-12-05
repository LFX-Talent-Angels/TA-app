import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import ReactMarkdown from 'react-markdown'
import { useLocation, useNavigate, useSearchParams } from 'react-router'
import { ArrowUp, RotateCw, Square, X } from 'lucide-react'
import { api } from '@/api/client'
import { useSettings } from '@/api/settings'
import type { ChatResponse, CommandInfo } from '@/api/types'
import { SummaryCard } from '@/components/artifacts/summary-card'
import { AttachButton } from '@/components/attach-button'
import { AttachmentChip, type Attachment } from '@/components/attachment-chip'
import type { Candidate } from '@/components/disambiguation-picker'
import { CanvasScope } from '@/components/node-link'
import { ModelDialog } from '@/components/model-settings'
import { SuiteResults } from '@/components/suite-results'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useWorkspace } from '@/components/workspace'
import { useHealth } from '@/hooks/use-health'
import { artifacts, fromTurn, useArtifacts } from '@/lib/artifacts'
import { answerMarkdown } from '@/lib/export'
import { suiteLabel, tidyLists } from '@/lib/suites'
import { attachInstruction, listFile, listItems, MAX_FILE_BYTES, readText, type AttachAction, type TagContext } from '@/lib/tagging'
import { cn } from '@/lib/utils'

interface Turn {
  id: number
  /** What was sent. */
  question: string
  /** What the user sees as their message. */
  shown: string
  status: 'pending' | 'done' | 'error'
  response?: ChatResponse
  error?: string
  /** The artifact this turn opened or updated, if any. */
  artifactId?: string
  /** The two below are for an attached file, which sends nothing to chat. */
  note?: string
  problem?: string
}

const message = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong.')

const EXAMPLES = [
  { title: 'chef', text: 'chef', blurb: 'One name, all five taxonomies, and a card with the published facts.' },
  { title: 'Compare two roles', text: 'compare web developer and software developer in ESCO', blurb: 'See how two occupations differ in one taxonomy.' },
  { title: 'Pay and outlook', text: 'what is the pay and outlook for software developers in BLS?', blurb: 'Median wage, projected growth and openings, with the source.' },
  { title: 'From one job to another', text: 'path from nurse to midwife in ESCO', blurb: 'The skill gap, the routes between them and a learning order.' },
  { title: 'Map a skill', text: '/map object-oriented programming', blurb: 'What surrounds it in the graph, node by node.' },
  { title: 'What comes next', text: '/successors marketing principles', blurb: 'What a skill leads to, with the taxonomy’s word kept apart from ours.' },
]

/** `text: null` leaves the composer alone: the chip only explains what is not here yet. */
const CHIPS: { label: string; text: string | null; caret?: number; hint?: string }[] = [
  { label: 'Map', text: '/map  --depth 2', caret: '/map '.length },
  { label: 'Path', text: 'path from  to ', caret: 'path from '.length },
  { label: 'What comes next', text: '/successors ' },
  { label: 'What comes before', text: '/predecessors ' },
  { label: 'Market list', text: 'connect these: ', hint: 'Paste your list, separated by commas, or attach a .txt, .csv, .xlsx or .json list.' },
  { label: 'Tag a file', text: null },
]

function Pending() {
  const [secs, setSecs] = useState(0)
  useEffect(() => {
    const t = setInterval(() => setSecs((s) => s + 1), 1000)
    return () => clearInterval(t)
  }, [])
  return (
    <div className="space-y-2">
      <div className="progress-line" aria-hidden />
      <p role="status" className="text-sm text-muted-foreground">
        Working{secs >= 4 ? `. Still going (${secs} s); some commands take a while` : '…'}
      </p>
    </div>
  )
}

function CopyMarkdown({ text }: { text: () => string }) {
  const [said, setSaid] = useState('')
  async function copy() {
    try {
      await navigator.clipboard.writeText(text())
      setSaid('Copied')
    } catch {
      setSaid('The browser did not allow copying')
    }
    setTimeout(() => setSaid(''), 3000)
  }
  return (
    <button type="button" onClick={() => void copy()} className="rounded px-1 hover:bg-muted hover:text-foreground">
      <span aria-live="polite">{said || 'Copy as Markdown'}</span>
    </button>
  )
}

/** What the turn cost, behind a small `?`. */
function Usage({ r }: { r: ChatResponse }) {
  if (!r.usage) return null
  const g = r.usage.gen_ai as { calls?: number }
  const cost = r.usage.cost_usd as { total?: number }
  return (
    <Popover>
      <PopoverTrigger aria-label="Usage for this answer" className="size-5 shrink-0 rounded-full text-xs hover:bg-muted hover:text-foreground aria-expanded:bg-muted">?</PopoverTrigger>
      <PopoverContent align="end" className="w-64 text-[13px]">
        {g.calls ?? 0} model calls, {r.usage.graph.queries} graph queries in {Math.round(r.usage.graph.total_ms)} ms
        {typeof cost.total === 'number' ? `, cost $${cost.total.toFixed(4)}` : ''}.
      </PopoverContent>
    </Popover>
  )
}

/** The taxonomies a reply read from (nodes returned, or searched by the capability), or none. */
function sourceText(r: ChatResponse): string | null {
  const out = (r.output ?? {}) as { suites?: Record<string, { status?: string }> }
  const searched = Object.entries(out.suites ?? {}).filter(([, s]) => !/^(not_searched|not_found|no_order_data|error)/.test(s.status ?? '')).map(([name]) => name)
  const ids = [...new Set([...r.results.filter((x) => x.nodes.length > 0).map((x) => x.suite), ...searched])]
  return ids.length ? `From ${ids.map(suiteLabel).join(', ')}` : null
}

/** The mark in the left margin: where the text beside it came from. */
function SourceMark({ model }: { model: boolean }) {
  return (
    <svg viewBox="0 0 24 24" className="absolute left-0 top-0.5 size-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {model ? <path d="M4 20l4-1 11-11-3-3L5 16z" /> : (<><circle cx="12" cy="12" r="3" /><circle cx="12" cy="12" r="8" strokeDasharray="2 3" /></>)}
    </svg>
  )
}

/** Markdown from the server, drawn without raw HTML (react-markdown escapes it). The kernel's
 *  plain-text replies use single newlines, so those break the line inside a paragraph. */
function Markdown({ text, reading }: { text: string; reading: boolean }) {
  return (
    <div className={cn('max-w-[68ch] space-y-2 text-pretty [&_code]:rounded [&_code]:bg-muted [&_code]:px-1 [&_p]:whitespace-pre-line [&_ol]:list-decimal [&_ol]:pl-5 [&_ul]:list-disc [&_ul]:pl-5', reading ? 'font-serif text-base leading-[1.55]' : 'text-sm leading-relaxed')}>
      <ReactMarkdown components={{ a: ({ href, children }) => <a href={href} target="_blank" rel="noreferrer" className="text-primary underline underline-offset-2">{children}</a> }}>{tidyLists(text)}</ReactMarkdown>
    </div>
  )
}

function Answer({ turn, onPick, onSend, busy, last, artifactId }: { turn: Turn; onPick: (c: Candidate) => void; onSend: (t: string) => void; busy: boolean; last: boolean; artifactId?: string }) {
  const { health } = useHealth()
  const r = turn.response
  if (!r) return null
  // The model only wrote this text if one is configured and this turn actually called it.
  const modelWritten = r.kind === 'chat' && (health?.llm_provider ?? 'none') !== 'none' && Number((r.usage?.gen_ai as { calls?: number } | undefined)?.calls ?? 0) > 0
  // Fixed text about Talent Angels itself is labelled as such, never as graph data.
  const own = r.source_note === 'From Talent Angels'
  const label = own ? r.source_note : r.kind === 'command' ? null : modelWritten ? 'Written by the model' : sourceText(r)

  return (
    <div className="relative space-y-2.5 pl-6.5">
      {(label || r.usage || r.text) && (
        <div className="flex min-h-5 items-center gap-2 text-xs text-muted-foreground">
          {label && <><SourceMark model={modelWritten} /><span>{label}</span></>}
          <span className="ml-auto flex shrink-0 items-center gap-1">
            {r.text && <CopyMarkdown text={() => answerMarkdown(label, r.text, r.results)} />}
            <Usage r={r} />
          </span>
        </div>
      )}
      {r.text && (
        <div className={cn(modelWritten && '-ml-3.5 border-l-2 border-dotted border-muted-foreground pl-3')}>
          <Markdown text={r.text} reading={r.kind !== 'command'} />
        </div>
      )}
      {artifactId && <SummaryCard id={artifactId} />}
      {r.results.length > 0 && <SuiteResults results={r.results} onPick={onPick} disabled={busy} />}
      {r.pending === 'choice' && <p className="text-xs text-muted-foreground">Choose one above, or type its number.</p>}
      {last && !!r.clarify_options?.length && (
        <div role="group" aria-label="Quick replies" className="flex flex-wrap gap-2">
          {r.clarify_options.slice(0, 4).map((o) => (
            <Button key={o} size="sm" variant="outline" onClick={() => onSend(o)} disabled={busy}>{o}</Button>
          ))}
        </div>
      )}
      {last && r.pending === 'confirm' && (
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={() => onSend('yes')} disabled={busy}>Yes, start</Button>
          <Button size="sm" variant="ghost" onClick={() => onSend('no')} disabled={busy}>No, cancel</Button>
        </div>
      )}
    </div>
  )
}

/** The sample file of market needs, with a few assumptions to check. */
const SAMPLE = '/samples/market-needs-uca.csv'

function Landing({ onPick, onSample }: { onPick: (text: string) => void; onSample: () => void }) {
  return (
    <section aria-labelledby="promise" className="space-y-5">
      <div className="space-y-2">
        <h1 id="promise" className="text-balance font-serif text-[28px] font-semibold leading-tight">Ask about any job or skill. Every answer cites its source.</h1>
        <p className="text-sm text-muted-foreground">Type <kbd className="rounded border px-1.5 text-xs">/</kbd> for commands, or start with one of these.</p>
      </div>
      <ul aria-label="Examples" className="divide-y border-y">
        <li>
          <button type="button" onClick={onSample} className="block w-full px-1 py-2.5 text-left hover:bg-muted">
            <span className="block text-xs text-muted-foreground">A market’s needs</span>
            <span className="block font-serif text-base">Try this: attach a sample list of needs</span>
            <span className="block text-[13px] text-muted-foreground">See unexpected connections, and which of the assumptions the graph supports.</span>
          </button>
        </li>
        {EXAMPLES.map((e) => (
          <li key={e.text}>
            <button type="button" onClick={() => onPick(e.text)} className="block w-full px-1 py-2.5 text-left hover:bg-muted">
              <span className="block text-xs text-muted-foreground">{e.title}</span>
              <span className="block font-serif text-base">{e.text}</span>
              <span className="block text-[13px] text-muted-foreground">{e.blurb}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

function ChatView({ sessionId, initialDraft, deepLink }: { sessionId: string | null; initialDraft: string; deepLink: string }) {
  const navigate = useNavigate()
  const { refreshThreads, newChatVersion, openCanvas, composerRequest, composerDone, setTitle } = useWorkspace()
  const [turns, setTurns] = useState<Turn[]>([])
  const [draft, setDraft] = useState(initialDraft)
  const [loadingTurns, setLoadingTurns] = useState(false)
  const [dialog, setDialog] = useState<'login' | 'model_pick' | null>(null)
  const [cmds, setCmds] = useState<CommandInfo[]>([])
  const [active, setActive] = useState(0)
  const [dismissed, setDismissed] = useState(false)
  const [chipHint, setChipHint] = useState<string | null>(null)
  const [contextPill, setContextPill] = useState<{ nodeId: string; label: string } | null>(null)
  const nextId = useRef(1)
  const endRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const cmdsLoaded = useRef(false)
  /** The conversation whose turns are on screen. null means a new chat. */
  const shownFor = useRef<string | null>(null)
  const prefilled = useRef(initialDraft)
  const lastNewChat = useRef(newChatVersion)
  const activeSession = useRef<string | null>(sessionId)
  const composerSeqSeen = useRef(0)
  const deepLinkedFor = useRef<string | null | undefined>(undefined)
  const fileRef = useRef<HTMLInputElement>(null)
  const running = turns.find((t) => t.status === 'pending')
  const busy = !!running
  const { health } = useHealth()
  const { mock } = useSettings()
  const canTag = mock || !!health?.jobs_enabled
  const [attachment, setAttachment] = useState<Attachment | null>(null)

  // A deep link (?a=<artifactId>) opens that tab once the conversation it belongs to is on
  // screen. Runs at most once per sessionId; unknown ids are ignored.
  function applyDeepLink(forSessionId: string | null) {
    if (deepLinkedFor.current === forSessionId) return
    deepLinkedFor.current = forSessionId
    if (!deepLink) return
    if (!artifacts.getSnapshot().all.some((a) => a.id === deepLink)) return
    artifacts.activate(deepLink)
    openCanvas({ focus: false })
  }

  // The URL decides which conversation is on screen.
  useEffect(() => {
    activeSession.current = sessionId
    if (shownFor.current === sessionId) return
    shownFor.current = sessionId
    if (sessionId === null) {
      artifacts.bindSession(null)
      setTurns([])
      applyDeepLink(null)
      return
    }
    let live = true
    let done = false
    setLoadingTurns(true)
    api.chatTurns(sessionId).then(
      (log) => {
        if (!live) return
        done = true
        artifacts.bindSession(sessionId, log.map((t) => ({ response: t.response })))
        // Every turn, slash commands included, with its full reply so results draw again.
        setTurns(log.map((t, i) => ({ id: nextId.current++, question: t.text, shown: t.text, status: 'done' as const, response: t.response, artifactId: fromTurn(i, t.response)?.id })))
        setLoadingTurns(false)
        if (artifacts.getSnapshot().open.length > 0) openCanvas({ focus: false })
        applyDeepLink(sessionId)
      },
      (e: unknown) => {
        if (!live) return
        setTurns([{ id: nextId.current++, question: '', shown: 'Reopen conversation', status: 'error', error: e instanceof Error ? e.message : 'Could not load the conversation.' }])
        setLoadingTurns(false)
      },
    )
    return () => {
      live = false
      if (!done) shownFor.current = null
    }
  }, [sessionId, openCanvas])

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
    setContextPill(null)
    setChipHint(null)
    setAttachment(null)
  }, [newChatVersion])

  // The slash-command list, fetched the first time a line starts with "/".
  useEffect(() => {
    if (!draft.startsWith('/') || cmdsLoaded.current) return
    cmdsLoaded.current = true
    api.chatCommands().then(setCmds, () => { cmdsLoaded.current = false })
  }, [draft])

  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }) }, [turns])

  // The heading follows the tabs' title rule ("Map: …"), not the raw first message.
  const first = turns[0]
  const heading = (first?.response && fromTurn(0, first.response)?.title) || first?.shown || ''
  useEffect(() => setTitle(heading), [heading, setTitle])

  const token = draft.startsWith('/') && !/\s/.test(draft) ? draft.slice(1).toLowerCase() : null
  const matches = token === null ? [] : cmds.filter((c) => c.name.startsWith(token))
  const popupOpen = matches.length > 0 && !dismissed
  const current = draft.startsWith('/') ? cmds.find((c) => c.name === draft.slice(1).split(/\s/)[0].toLowerCase()) : undefined

  const patch = (id: number, p: Partial<Turn>) => setTurns((cur) => cur.map((t) => (t.id === id ? { ...t, ...p } : t)))

  /** The conversation on screen, created now if this is its first thing. */
  async function ensureSession(): Promise<string> {
    if (activeSession.current) return activeSession.current
    const sid = (await api.createSession()).session_id
    activeSession.current = sid
    // The route change must not reload the turns we are about to draw.
    shownFor.current = sid
    void navigate(`/c/${encodeURIComponent(sid)}`, { replace: true })
    artifacts.bindSession(sid)
    return sid
  }

  async function send(question: string, shown = question) {
    const id = nextId.current++
    setTurns((cur) => [...cur, { id, question, shown, status: 'pending' }])
    try {
      // A conversation exists before its first turn, so Stop has something to stop.
      let sid = await ensureSession()
      const response = await api.chat({ text: question, session_id: sid })
      // The user may have switched conversation while this ran: it is not the one on screen now.
      if (activeSession.current !== sid) return refreshThreads()
      if (response.session_id !== sid) {
        sid = response.session_id
        activeSession.current = sid
        shownFor.current = sid
        void navigate(`/c/${encodeURIComponent(sid)}`, { replace: true })
      }
      const a = artifacts.addFromTurn(id, response)
      patch(id, { status: 'done', response, artifactId: a?.id })
      if (a) openCanvas({ focus: false })
      refreshThreads()
      if (response.request) setDialog(response.request)
    } catch (e) {
      patch(id, { status: 'error', error: e instanceof Error ? e.message : 'Something went wrong.' })
    }
  }

  /** Upload, start the tag job, open the tab. Leaves quietly if the conversation was switched. */
  async function tag(turn: number, file: File) {
    const from = activeSession.current
    const up = await api.uploadTag(file)
    if (activeSession.current !== from) return
    await ensureSession()
    const noLlm = !(health?.jobs_allow_model && health.llm_provider !== 'none')
    const context: TagContext = { projectId: up.id, filename: up.filename, path: up.path, noLlm, rows: up.rows, losses: up.losses }
    try {
      context.jobId = (await api.startJob({ capability: 'tag', input: { path: up.path, no_llm: noLlm } })).id
    } catch (e) {
      context.startError = message(e) // the upload is kept: the tab offers to start again
    }
    const a = artifacts.openTag(up.id, up.filename, context)
    patch(turn, { status: 'done', artifactId: a.id, note: [`${up.rows} rows. The table is in the canvas.`, ...up.warnings].join(' ') })
    openCanvas({ focus: false })
    refreshThreads()
  }

  /** Picking a file only reads it: the user says what happens next. */
  async function attach(file: File) {
    setAttachment({ file })
    const only = (a: Attachment) => setAttachment((cur) => (cur?.file === file ? a : cur))
    try {
      if (file.size > MAX_FILE_BYTES) throw new Error('The file is larger than 10 MB.')
      only({ file, info: await api.parseAttachment(file) })
    } catch (e) {
      // A list too long to map can still be tagged.
      const lines = /\.(txt|csv)$/i.test(file.name) ? listItems(file.name, await readText(file)) : null
      only({ file, error: message(e), tagOnly: lines?.length ? lines.map((item) => ({ item })) : undefined })
    }
  }

  async function attachSample() {
    try {
      const res = await fetch(SAMPLE)
      if (!res.ok) throw new Error()
      await attach(new File([await res.blob()], SAMPLE.split('/').pop()!, { type: 'text/csv' }))
    } catch {
      setChipHint('The sample file could not be loaded.')
    }
  }

  /** One instruction about the attached file. A refusal puts the file back to try again. */
  async function run(what: AttachAction, shown: string) {
    const held = attachment!
    const { file, info } = held
    const items = info?.items ?? held.tagOnly ?? []
    const id = nextId.current++
    setAttachment(null)
    setTurns((cur) => [...cur, { id, question: '', shown: `${shown} (${file.name})`, status: 'pending' }])
    try {
      if (what === 'tag') {
        // A table goes up as it is; a list becomes a one-column table the tagger can read.
        const upload = info?.kind === 'table' ? file : listFile(file, /\.(txt|csv)$/i.test(file.name) ? await readText(file) : '', items.map((i) => i.item))
        return await tag(id, upload)
      }
      const from = activeSession.current
      const output = await api.discover({ items })
      if (activeSession.current !== from) return
      await ensureSession()
      const a = artifacts.addList(output as unknown as Record<string, unknown>, what === 'assumptions' ? { focus: 'assumptions' } : {})
      patch(id, { status: 'done', artifactId: a.id, note: what === 'assumptions' ? 'Your assumptions are checked in the canvas.' : `${items.length} items mapped. The result is in the canvas.` })
      openCanvas({ focus: false })
    } catch (e) {
      patch(id, { status: 'done', problem: message(e) })
      setAttachment((cur) => cur ?? { ...held, error: message(e) })
    }
  }

  function stop() {
    const sid = activeSession.current
    if (sid) void api.cancelChat(sid).catch(() => undefined)
  }

  // Esc stops a running turn, like in the terminal. Does not fire when focus mode's own Esc
  // handler (capture phase) already claimed the key.
  useEffect(() => {
    if (!busy) return
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.defaultPrevented) return
      if (e.key === 'Escape') stop()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  })

  // A request from elsewhere (a node card's "tell me more", say) fills in or sends the composer.
  useEffect(() => {
    if (!composerRequest || composerRequest.seq === composerSeqSeen.current) return
    composerSeqSeen.current = composerRequest.seq
    composerDone()
    const { text, send: shouldSend, context } = composerRequest
    setDraft(text)
    setContextPill(context ?? null)
    requestAnimationFrame(() => {
      inputRef.current?.focus()
      inputRef.current?.setSelectionRange(text.length, text.length)
    })
    if (shouldSend && !busy) {
      setDraft('')
      void send(text)
    }
  }, [composerRequest?.seq])

  function submit(e: FormEvent) {
    e.preventDefault()
    const q = draft.trim()
    if (!q || busy) return
    const ready = attachment?.info || attachment?.tagOnly
    const wanted = ready ? attachInstruction(q) : null
    if (wanted && wanted !== 'tag' && attachment?.info?.kind !== 'list') {
      setAttachment({ ...attachment!, error: 'This file is a table for tagging, not a list to map.' })
      return
    }
    if (wanted === 'tag' && !canTag) {
      setAttachment({ ...attachment!, error: 'Tagging is off on this server (TA_JOBS_ENABLED=1).' })
      return
    }
    setDraft('')
    setContextPill(null)
    setChipHint(null)
    if (wanted) return void run(wanted, q)
    // /v1/chat has no context field; it reads a node id as an exact hit, so send that.
    void send(contextPill && q === `tell me about ${contextPill.label}` ? contextPill.nodeId : q, q)
  }

  function prefill(text: string, caret = text.length) {
    setDraft(text)
    setActive(0)
    setDismissed(false)
    inputRef.current?.focus()
    requestAnimationFrame(() => inputRef.current?.setSelectionRange(caret, caret))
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

  // What an attached file made has no turn on the server: after a reload this is the way back to it.
  const { all } = useArtifacts()
  const kept = loadingTurns ? [] : all.filter((a) => a.turnId === null && (a.kind === 'tag' || a.kind === 'discover') && !turns.some((t) => t.artifactId === a.id))
  const empty = turns.length === 0 && !loadingTurns && kept.length === 0

  return (
    <div className="flex flex-1 flex-col">
      <CanvasScope>
      <div role="log" aria-live="polite" aria-label="Conversation" className="flex-1 space-y-6">
        {loadingTurns && <p role="status" className="text-sm text-muted-foreground">Loading the conversation{'…'}</p>}
        {empty && sessionId === null && <Landing onPick={prefill} onSample={() => void attachSample()} />}
        {empty && sessionId !== null && <p className="text-muted-foreground">This conversation is empty. Ask something below.</p>}
        {turns.map((t, i) => (
          <div key={t.id} className="msg-in space-y-2">
            <p className="ml-auto w-fit max-w-[85%] rounded-[10px] rounded-br-sm bg-muted px-3 py-1.5 text-sm">{t.shown}</p>
            {t.status === 'pending' && <Pending />}
            {t.status === 'error' && (
              <div role="alert" className="flex flex-wrap items-center gap-3 border-l-2 border-destructive pl-3 text-sm">
                <span>{t.error}</span>
                {t.question && (
                  <Button size="sm" variant="outline" onClick={() => retry(t)} disabled={busy}>
                    <RotateCw aria-hidden /> Retry
                  </Button>
                )}
              </div>
            )}
            {t.status === 'done' && !t.response && <Attached turn={t} />}
            {t.status === 'done' && (
              <Answer
                turn={t}
                busy={busy}
                last={i === turns.length - 1}
                artifactId={t.artifactId}
                onSend={(x) => void send(x)}
                onPick={(c: Candidate) => void send(c.id, `${c.label} (${c.suite ? suiteLabel(c.suite) : c.kind})`)}
              />
            )}
          </div>
        ))}
        {kept.length > 0 && (
          <section aria-label="From attached files" className="space-y-1 pl-6.5">
            {kept.map((a) => <SummaryCard key={a.id} id={a.id} />)}
          </section>
        )}
        <div ref={endRef} />
      </div>
      </CanvasScope>

      <form onSubmit={submit} className="sticky bottom-0 z-10 -mx-5 mt-6 bg-background px-4 pb-4 pt-2">
        <div className="space-y-1.5">
          <ul aria-label="Command templates" className="-ml-0.5 flex flex-wrap gap-0.5">
            {CHIPS.map((c) => (
              <li key={c.label}>
                <button
                  type="button"
                  className="rounded px-1.5 py-0.5 text-[13px] text-muted-foreground hover:bg-muted hover:text-foreground"
                  onClick={() => {
                    if (c.text !== null) {
                      setChipHint(c.hint ?? null)
                      return prefill(c.text, c.caret)
                    }
                    setChipHint(canTag ? null : 'Tagging is off on this server. The operator can turn it on with TA_JOBS_ENABLED=1.')
                    if (canTag && !busy) fileRef.current?.click()
                  }}
                >
                  {c.label}
                </button>
              </li>
            ))}
          </ul>
          {chipHint && <p role="status" className="text-xs text-muted-foreground" data-testid="chip-hint">{chipHint}</p>}
          {contextPill && (
            <div className="flex w-fit items-center gap-1.5 text-xs text-muted-foreground" data-testid="context-pill">
              <span>Context: {contextPill.label}</span>
              <button type="button" aria-label="Clear context" onClick={() => setContextPill(null)} className="rounded p-0.5 hover:bg-muted">
                <X className="size-3" aria-hidden />
              </button>
            </div>
          )}
          {attachment && (
            <AttachmentChip
              attachment={attachment}
              canTag={canTag}
              busy={busy}
              onRun={(what) => void run(what, what === 'map' ? 'Map how these connect' : what === 'tag' ? 'Tag against taxonomies' : 'Check our assumptions')}
              onRemove={() => setAttachment(null)}
            />
          )}
          <div className="relative flex items-center gap-1.5 rounded-[10px] border bg-card p-1.5 has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-ring">
            {popupOpen && (
              <ul id="slash-list" role="listbox" aria-label="Commands" className="absolute bottom-full left-0 mb-2 max-h-72 w-full overflow-auto rounded-lg border bg-popover p-1 shadow-pop">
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
            <AttachButton inputRef={fileRef} onPick={(f) => void attach(f)} disabled={busy} />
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
              onChange={(e) => {
                setDraft(e.target.value)
                setActive(0)
                setDismissed(false)
                if (contextPill && e.target.value !== `tell me about ${contextPill.label}`) setContextPill(null)
              }}
              onKeyDown={keys}
              placeholder="Ask, or type / for commands"
              autoComplete="off"
              spellCheck={false}
              maxLength={1000}
              className="h-9 border-0 bg-transparent focus-visible:ring-0 focus-visible:outline-none dark:bg-transparent"
            />
            {running?.question ? (
              <Button type="button" variant="outline" size="icon" onClick={stop} aria-label="Stop" title="Stop (Esc)">
                <Square aria-hidden />
              </Button>
            ) : (
              <Button type="submit" size="icon" disabled={busy || !draft.trim()} aria-label="Ask" title="Ask">
                <ArrowUp aria-hidden />
              </Button>
            )}
          </div>
          {current && <p className="text-xs text-muted-foreground" data-testid="slash-hint"><code>/{current.name} {current.args}</code>: {current.description}</p>}
        </div>
      </form>

      <ModelDialog open={dialog !== null} onOpenChange={(o) => !o && setDialog(null)} title={dialog === 'model_pick' ? 'Pick a model' : 'Connect a model'} />
    </div>
  )
}

/** What came of an attached file: a line about it and its tab. */
function Attached({ turn }: { turn: Turn }) {
  return (
    <div className="space-y-2 pl-6.5">
      {turn.note && <p className="text-sm">{turn.note}</p>}
      {turn.problem && <p role="alert" className="border-l-2 border-destructive pl-3 text-sm">{turn.problem}</p>}
      {turn.artifactId && <SummaryCard id={turn.artifactId} />}
    </div>
  )
}

/** `/` is a new chat; `/c/:sessionId` is an existing one. One route, so a first turn does not remount it. */
export function Chat() {
  const { pathname } = useLocation()
  const [params] = useSearchParams()
  const match = /^\/c\/([^/]+)\/?$/.exec(pathname)
  return (
    <ChatView
      sessionId={match ? decodeURIComponent(match[1]) : null}
      initialDraft={params.get('q') ?? ''}
      deepLink={params.get('a') ?? ''}
    />
  )
}
