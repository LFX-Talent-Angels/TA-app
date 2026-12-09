import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router'
import { ArrowRight, Loader2, Plus, RotateCw, Send, Trash2 } from 'lucide-react'
import { api } from '@/api/client'
import type { QueryResponse, TurnMemo } from '@/api/types'
import type { Candidate } from '@/components/disambiguation-picker'
import { NodeChip } from '@/components/node-chip'
import { SuiteResults } from '@/components/suite-results'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useHealth } from '@/hooks/use-health'
import { suiteLabel } from '@/lib/suites'

interface Turn {
  id: number
  /** What was sent. For a pick this is the node's exact name (the API does not take node ids here). */
  question: string
  /** Narrows the search to one taxonomy (used for picks). */
  suite?: string
  /** What the user sees as their message. */
  shown: string
  status: 'pending' | 'done' | 'error'
  response?: QueryResponse
  memo?: TurnMemo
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
      <Loader2 className="size-4 animate-spin" aria-hidden />
      Searching the taxonomies{secs >= 4 ? `. Still working (${secs} s); some questions take up to 16 s` : '…'}
    </p>
  )
}

function Usage({ r }: { r: QueryResponse }) {
  const g = r.usage.gen_ai as { calls?: number; request_model?: string }
  const cost = r.usage.cost_usd as { total?: number }
  return (
    <details className="text-xs text-muted-foreground">
      <summary className="cursor-pointer select-none">Usage</summary>
      <p className="mt-1">
        {g.calls ?? 0} model calls · {r.usage.graph.queries} graph queries in {r.usage.graph.total_ms} ms
        {typeof cost.total === 'number' ? ` · cost $${cost.total.toFixed(4)}` : ''}
      </p>
    </details>
  )
}

function Answer({ turn, onPick, busy }: { turn: Turn; onPick: (c: Candidate) => void; busy: boolean }) {
  const { health } = useHealth()
  const r = turn.response
  const text = r?.answer ?? turn.memo?.answer ?? ''
  // The model only wrote this text if one is configured and this turn actually called it.
  const modelWritten = (health?.llm_provider ?? 'none') !== 'none' && (r ? Number((r.usage.gen_ai as { calls?: number }).calls ?? 0) > 0 : true)
  const results = r ? (r.results.length ? r.results : [r.result]) : []

  return (
    <div className="space-y-3 rounded-lg border bg-card p-4">
      {r && r.plan.length > 0 && (
        <ol aria-label="Steps taken" className="flex flex-wrap items-center gap-1">
          {r.plan.map((p, i) => (
            <li key={`${p}-${i}`} className="flex items-center gap-1">
              {i > 0 && <ArrowRight className="size-3 text-muted-foreground" aria-hidden />}
              <Badge variant="outline">{p}</Badge>
            </li>
          ))}
        </ol>
      )}
      <div>
        <Badge variant={modelWritten ? 'secondary' : 'outline'} className="mb-1.5">
          {modelWritten ? 'Written by the model' : 'From the graph'}
        </Badge>
        <p className="whitespace-pre-line text-pretty leading-relaxed">{text}</p>
      </div>
      {r && <SuiteResults results={results} onPick={onPick} disabled={busy} />}
      {turn.memo && !r && (
        <div className="flex flex-wrap gap-1.5">
          {turn.memo.suites.flatMap((s) =>
            s.node_ids.map((id, i) => (
              <NodeChip key={id} id={id} label={s.node_labels[i] ?? id} kind={s.capability} suite={s.suite} />
            )),
          )}
        </div>
      )}
      {r && <Usage r={r} />}
    </div>
  )
}

export function Chat() {
  const [params, setParams] = useSearchParams()
  const session = params.get('session')
  const [turns, setTurns] = useState<Turn[]>([])
  const [draft, setDraft] = useState(params.get('q') ?? '')
  const [confirmErase, setConfirmErase] = useState(false)
  const [eraseError, setEraseError] = useState<string | null>(null)
  const nextId = useRef(1)
  const endRef = useRef<HTMLDivElement>(null)
  const busy = turns.some((t) => t.status === 'pending')

  // Reopen an existing session: load its turns once.
  useEffect(() => {
    if (!session) return
    let live = true
    api.sessionHistory(session).then(
      (h) => {
        if (!live) return
        setTurns((cur) => (cur.length ? cur : h.turns.map((m) => ({ id: nextId.current++, question: m.question, shown: m.question, status: 'done', memo: m }))))
      },
      (e: unknown) => {
        if (live) setTurns((cur) => (cur.length ? cur : [{ id: nextId.current++, question: '', shown: 'Reopen conversation', status: 'error', error: e instanceof Error ? e.message : 'Could not load the conversation.' }]))
      },
    )
    return () => { live = false }
    // Only on first mount: later session changes come from this page itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }) }, [turns])

  const patch = (id: number, p: Partial<Turn>) => setTurns((cur) => cur.map((t) => (t.id === id ? { ...t, ...p } : t)))

  async function send(question: string, shown = question, suite?: string) {
    const id = nextId.current++
    setTurns((cur) => [...cur, { id, question, suite, shown, status: 'pending' }])
    try {
      let sid = session
      if (!sid) {
        sid = (await api.createSession()).session_id
        setParams({ session: sid }, { replace: true })
      }
      const response = await api.query({ question, session_id: sid, ...(suite ? { suite } : {}) })
      patch(id, { status: 'done', response })
    } catch (e) {
      patch(id, { status: 'error', error: e instanceof Error ? e.message : 'Something went wrong.' })
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    const q = draft.trim()
    if (!q || busy) return
    setDraft('')
    void send(q)
  }

  function retry(t: Turn) {
    setTurns((cur) => cur.filter((x) => x.id !== t.id))
    void send(t.question, t.shown, t.suite)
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
            <p className="text-muted-foreground">Ask about a job or skill. Answers cite the taxonomy nodes they come from.</p>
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
        {turns.map((t) => (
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
                onPick={(c: Candidate) => void send(c.label, `${c.label} (${c.suite ? suiteLabel(c.suite) : c.kind})`, c.suite)}
              />
            )}
          </div>
        ))}
        <div ref={endRef} />
      </div>

      <form onSubmit={submit} className="sticky bottom-0 mt-6 flex gap-2 bg-background/95 py-3 backdrop-blur">
        <label htmlFor="ask" className="sr-only">Ask a question</label>
        <Input id="ask" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Ask about a job or skill…" autoComplete="off" maxLength={1000} />
        <Button type="submit" disabled={busy || !draft.trim()}>
          <Send aria-hidden /> Ask
        </Button>
      </form>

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
