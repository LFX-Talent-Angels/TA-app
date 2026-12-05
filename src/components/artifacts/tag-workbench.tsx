import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Search, Undo2 } from 'lucide-react'
import { api, ApiError } from '@/api/client'
import type { TagFileKind, TagFiles, TagRow } from '@/api/types'
import { ExportMenu } from '@/components/export-menu'
import { TagRowView } from '@/components/tag-row'
import { Button } from '@/components/ui/button'
import { useHealth } from '@/hooks/use-health'
import { useJob } from '@/hooks/use-job'
import { artifacts, type Artifact } from '@/lib/artifacts'
import { download, toCsv, type ExportItem } from '@/lib/export'
import { shouldPoll } from '@/lib/jobs'
import { suiteLabel } from '@/lib/suites'
import {
  cellKey, editFor, EMPTY_STAGING, FILTERS, inFilter, MAX_DECISIONS, matches, runSave, stagingReducer, tableRows,
  type Choice, type Edit, type Filter, type Staging, type StagingAction, type TagContext,
} from '@/lib/tagging'
import { cn } from '@/lib/utils'

/** Rows drawn at once. */
const PAGE = 200

const FILE_LABELS: Record<TagFileKind, string> = {
  original: 'Your file, unchanged',
  tagged: 'Your file + tag columns',
  review: 'Review workbook',
  gaps: 'Gaps (CSV)',
}

const message = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong.')

/** shortcut: every row is read and filtered in the browser; page on the server past ~10,000 rows. */
async function readTable(id: string): Promise<{ suites: string[]; rows: TagRow[] }> {
  let page = await api.tagRows(id)
  const rows = [...page.rows]
  while (rows.length < page.total && page.rows.length > 0) {
    page = await api.tagRows(id, rows.length)
    rows.push(...page.rows)
  }
  return { suites: page.suites, rows }
}

function Segment<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, string, number?][]; onChange: (v: T) => void }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap rounded-lg bg-muted p-0.5">
      {options.map(([v, name, count]) => (
        <button key={v} type="button" aria-pressed={value === v} onClick={() => onChange(v)} className="rounded-md px-2 py-0.5 text-[13px] text-muted-foreground hover:text-foreground aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-xs">
          {name}
          {count !== undefined && <span className="ml-1.5 text-xs text-muted-foreground">{count}</span>}
        </button>
      ))}
    </div>
  )
}

/**
 * A tagging project: the job's progress, then the table. Decisions are staged on the artifact (so
 * they survive a tab switch and a reload) and sent together; the rows are always read again.
 */
export function TagWorkbench({ artifact }: { artifact: Artifact }) {
  const ctx = artifact.context as unknown as TagContext
  const id = ctx.projectId
  const staging = ctx.staging ?? EMPTY_STAGING
  const stagedCount = Object.keys(staging.edits).length
  const { job, error: jobError, set: setJob } = useJob(ctx.jobId ?? null)
  const running = !!ctx.jobId && !jobError && shouldPoll(job)
  const allowModel = !!useHealth().health?.jobs_allow_model

  const [table, setTable] = useState<{ suites: string[]; rows: TagRow[] } | null>(null)
  const [files, setFiles] = useState<TagFiles | null>(null)
  const [loadError, setLoadError] = useState('')
  const [reload, setReload] = useState(0)
  const [suite, setSuite] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [q, setQ] = useState('')
  const [page, setPage] = useState(0)
  const [open, setOpen] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [saving, setSaving] = useState(false)
  const [notes, setNotes] = useState<string[]>([])
  const [error, setError] = useState('')
  const root = useRef<HTMLDivElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)

  // Rows and files: on open, when a job starts and when it ends.
  useEffect(() => {
    let live = true
    const failed = (e: unknown) => {
      if (live) setLoadError(e instanceof ApiError && e.status === 404 ? 'This project is not on the server any more, or it belongs to another profile.' : message(e))
    }
    readTable(id).then((t) => {
      if (!live) return
      setTable(t)
      setLoadError('')
    }, failed)
    api.tagFiles(id).then((f) => live && setFiles(f), failed)
    return () => { live = false }
  }, [id, ctx.jobId, running, reload])

  const suites = table?.suites ?? []
  const shownSuites = suite && suites.includes(suite) ? [suite] : suites
  const tagged = suites.length > 0
  const rows = table?.rows ?? []
  const filtered = tagged ? rows.filter((r) => matches(r, shownSuites, filter, q)) : rows
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE))
  const at = Math.min(page, pages - 1)
  const shown = filtered.slice(at * PAGE, (at + 1) * PAGE)
  const cells = rows.flatMap((r) => shownSuites.flatMap((s) => r.taxonomies[s] ?? []))
  const count = (f: Filter) => cells.filter((c) => inFilter(c, f)).length
  /** What "Accept all shown" would take: proposed tags still waiting for you. */
  const proposed = shown.flatMap((r) => shownSuites.flatMap((s): Edit[] => {
    const cell = r.taxonomies[s]
    if (cell?.verdict !== 'review' || !cell.tags.length || staging.edits[cellKey(r.unit_key, s)]) return []
    const e = editFor(r, s, { action: 'approve' })
    return e ? [e] : []
  }))

  // Through the store, not this render's copy: a save can end after the tab was left.
  const dispatch = (a: StagingAction) => {
    const now = artifacts.getSnapshot().all.find((x) => x.id === artifact.id)
    if (now) artifacts.setContext(artifact.id, { staging: stagingReducer((now.context.staging as Staging | undefined) ?? EMPTY_STAGING, a) })
  }

  function choose(row: TagRow, s: string, choice: Choice) {
    const e = editFor(row, s, choice)
    if (!e) return
    dispatch({ type: 'stage', edits: [e] })
    setOpen(null)
  }

  function narrow(change: () => void) {
    change()
    setPage(0)
    setConfirming(false)
  }

  async function save() {
    setSaving(true)
    setError('')
    setNotes([])
    try {
      const result = await runSave(staging, (d) => api.tagDecide(id, d), dispatch)
      const fresh = new Map(result.rows.map((r) => [r.unit_key, r]))
      setTable((t) => t && { ...t, rows: t.rows.map((r) => fresh.get(r.unit_key) ?? r) })
      const left = stagedCount - Math.min(stagedCount, MAX_DECISIONS)
      setNotes([
        `Saved ${result.applied} ${result.applied === 1 ? 'decision' : 'decisions'}.${left ? ` ${left} more are still unsaved: save again when your files are up to date.` : ''}`,
        ...result.warnings,
      ])
      if (result.job) artifacts.setContext(artifact.id, { jobId: result.job.id })
    } catch (e) {
      setError(message(e))
    } finally {
      setSaving(false)
    }
  }

  async function start(input: Record<string, unknown> = { path: ctx.path, no_llm: ctx.noLlm }) {
    setError('')
    try {
      const j = await api.startJob({ capability: 'tag', input })
      artifacts.setContext(artifact.id, { jobId: j.id, startError: undefined })
    } catch (e) {
      setError(message(e))
    }
  }

  async function stop() {
    if (!ctx.jobId) return
    try {
      setJob(await api.cancelJob(ctx.jobId))
    } catch (e) {
      setError(message(e))
    }
  }

  function keys(e: KeyboardEvent<HTMLDivElement>) {
    const el = e.target as HTMLElement
    // The cell editor is a portal: its events arrive here, but it is not inside.
    if (e.metaKey || e.ctrlKey || e.altKey || !e.currentTarget.contains(el) || el.closest('input, textarea')) return
    if (e.key === '/') {
      e.preventDefault()
      searchRef.current?.focus()
      return
    }
    if (e.key === 'u') return saving ? undefined : dispatch({ type: 'undo' })
    const cell = el.closest<HTMLElement>('[data-cell]')
    if (e.key === 'j' || e.key === 'k') {
      e.preventDefault()
      const r = cell ? Number(cell.dataset.r) + (e.key === 'j' ? 1 : -1) : 0
      const s = cell?.dataset.suite ?? shownSuites[0]
      root.current?.querySelector<HTMLElement>(`[data-cell][data-r="${r}"][data-suite="${s}"]`)?.focus()
      return
    }
    if (!cell) return
    const row = shown[Number(cell.dataset.r)]
    const s = cell.dataset.suite!
    if (e.key === 'a') choose(row, s, { action: 'approve' })
    else if (e.key === 'g') choose(row, s, { action: 'mark_gap' })
    else if (/^[2-4]$/.test(e.key)) choose(row, s, { action: 'use_alt', index: Number(e.key) })
  }

  const items = (): ExportItem[] => {
    const kinds = (Object.keys(FILE_LABELS) as TagFileKind[]).filter((k) => !(k === 'tagged' && /\.json$/i.test(ctx.filename)))
    return [
      ...kinds.map((kind): ExportItem => {
        const f = files?.files.find((x) => x.kind === kind)
        const made = kind !== 'original'
        return {
          label: FILE_LABELS[kind],
          off: made && (running || saving) ? 'Updating…' : f ? undefined : 'Not made yet',
          notes: [
            f?.filename,
            ...(f?.notes ?? []),
            made && f?.stale && !running && 'Older than your saved decisions',
            made && stagedCount > 0 && 'Save your decisions first to include them',
          ].filter((n): n is string => !!n),
          run: async () => download(await api.tagFile(id, kind), f!.filename),
        }
      }),
      {
        label: 'Table as CSV',
        off: tagged && filtered.length ? undefined : 'Nothing to save yet',
        notes: [`The ${filtered.length} ${filtered.length === 1 ? 'row' : 'rows'} your filter shows`, ...(stagedCount ? ['Unsaved decisions are not in it'] : [])],
        run: () => download(toCsv(tableRows(filtered, shownSuites)), `${ctx.filename.replace(/\.[^.]*$/, '')}-table.csv`, 'text/csv'),
      },
    ]
  }

  const stale = !running && files?.files.some((f) => f.stale) ? files.job_input : null
  const ended = !running && table && !tagged
  const why = ctx.startError
    ?? jobError
    ?? (job?.status === 'failed' ? `Tagging failed: ${job.result?.error ?? 'no reason given'}`
      : job?.status === 'cancelled' ? 'Stopped before any tags were written.'
        : job?.status === 'interrupted' ? 'The server stopped while this job was running.'
          : 'This file has not been tagged yet.')
  const step = job?.step

  return (
    <div ref={root} onKeyDown={keys} className="-m-5 flex h-[calc(100svh-3rem)] flex-col">
      <ExportMenu items={items} />
      <header className="flex flex-wrap items-start gap-3 px-5 pb-2.5 pt-4">
        <div className="min-w-64 flex-1">
          <h2 className="break-words font-serif text-[21px] font-semibold leading-tight">{ctx.filename}</h2>
          <p className="text-[13px] text-muted-foreground" data-testid="tag-meta">
            {!table ? 'Reading the rows…'
              : tagged ? `${rows.length} rows tagged against ${shownSuites.map(suiteLabel).join(' and ')}. Tags: ${count('review')} to review, ${count('partial')} partial, ${count('gap')} ${count('gap') === 1 ? 'gap' : 'gaps'}.${ctx.noLlm ? ' Search only, without the model.' : ''}`
                : `${rows.length} rows, not tagged yet.`}
          </p>
          {ctx.losses.length > 0 && <p className="mt-1 text-xs text-muted-foreground">The copy with tag columns will not keep everything: {ctx.losses.join('. ')}.</p>}
        </div>
        {suites.length > 1 && <Segment label="Taxonomy" value={suite} options={[['', 'All taxonomies'], ...suites.map((s): [string, string] => [s, suiteLabel(s)])]} onChange={(v) => narrow(() => setSuite(v))} />}
        {proposed.length > 0 && (
          <Button
            variant="ghost"
            size="sm"
            onBlur={() => setConfirming(false)}
            onClick={() => {
              if (!confirming) return setConfirming(true)
              dispatch({ type: 'stage', edits: proposed })
              setConfirming(false)
            }}
          >
            {confirming ? `Accept ${proposed.length} proposed ${proposed.length === 1 ? 'tag' : 'tags'}? Click again` : 'Accept all shown'}
          </Button>
        )}
      </header>

      {running && (
        <div className="space-y-1.5 border-t px-5 py-2.5">
          <div className="flex items-center gap-3 text-[13px]">
            <span role="status" className="min-w-0 flex-1 truncate">{tagged ? 'Updating your files' : 'Tagging'}{step ? `: ${step.label}` : '…'}</span>
            {step && <span className="tabular-nums text-muted-foreground">{step.done} of {step.total}</span>}
            <Button variant="ghost" size="sm" onClick={() => void stop()}>Stop</Button>
          </div>
          <div role="progressbar" aria-label={step?.label ?? 'Tagging'} aria-valuemin={0} aria-valuemax={step?.total ?? 1} aria-valuenow={step?.done ?? 0} className="h-0.5 overflow-hidden bg-border">
            <div className="h-full origin-left bg-foreground transition-transform duration-500" style={{ transform: `scaleX(${step?.total ? step.done / step.total : 0})` }} />
          </div>
        </div>
      )}
      {ended && (
        <div className="flex flex-wrap items-center gap-3 border-t px-5 py-2.5 text-[13px]">
          <span role="status">{why}</span>
          <Button size="sm" variant="outline" onClick={() => void start()}>Start tagging</Button>
        </div>
      )}
      {stale && (
        <div className="flex flex-wrap items-center gap-3 border-t px-5 py-2.5 text-[13px]">
          <span>The download files are older than your saved decisions.</span>
          <Button size="sm" variant="outline" onClick={() => void start(stale)}>Rebuild files</Button>
        </div>
      )}
      {(loadError || error || (tagged && job?.status === 'failed')) && (
        <div role="alert" className="flex items-center gap-3 border-t px-5 py-2 text-[13px] text-destructive">
          <p>{loadError || error || `The last run failed: ${job?.result?.error ?? 'no reason given'}`}</p>
          {loadError && <Button size="sm" variant="outline" onClick={() => { setLoadError(''); setReload((n) => n + 1) }}>Retry</Button>}
        </div>
      )}

      {tagged && (
        <div className="flex flex-wrap items-center gap-2 px-5 pb-2.5">
          <Segment label="Show rows" value={filter} options={FILTERS.map(([f, name]) => [f, name, rows.filter((r) => matches(r, shownSuites, f, '')).length])} onChange={(v) => narrow(() => setFilter(v))} />
          <label className="ml-auto flex items-center gap-1.5 rounded-md border bg-background px-2 py-1 text-muted-foreground has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-ring">
            <Search className="size-3.5" aria-hidden />
            <span className="sr-only">Search rows</span>
            <input ref={searchRef} type="search" value={q} onChange={(e) => narrow(() => setQ(e.target.value))} placeholder="Search rows" autoComplete="off" className="w-36 bg-transparent text-[13px] text-foreground outline-none" />
          </label>
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-auto border-t">
        {table && (
          <table className={cn('w-full border-collapse text-sm', tagged && 'min-w-[40rem]')}>
            <caption className="sr-only">Rows of {ctx.filename} and their tags</caption>
            <thead className="text-left text-xs text-muted-foreground [&_th]:sticky [&_th]:top-0 [&_th]:z-10 [&_th]:bg-card [&_th]:py-2 [&_th]:font-medium [&_th]:shadow-[inset_0_-1px_0_var(--border)]">
              <tr>
                <th scope="col" className="w-11 pl-5 pr-3">Row</th>
                <th scope="col" className="px-3">Your text</th>
                {shownSuites.map((s) => <th key={s} scope="col" className="px-3">{suiteLabel(s)} tag</th>)}
              </tr>
            </thead>
            <tbody>
              {shown.map((row, i) => (
                <TagRowView
                  key={row.unit_key}
                  row={row}
                  index={i}
                  suites={shownSuites}
                  staging={staging}
                  open={open?.startsWith(`${row.unit_key}|`) ? open.slice(row.unit_key.length + 1) : null}
                  onOpen={(s) => setOpen(s ? cellKey(row.unit_key, s) : null)}
                  onChoose={(s, c) => choose(row, s, c)}
                  allowModel={allowModel}
                />
              ))}
            </tbody>
          </table>
        )}
        {table && shown.length === 0 && <p className="px-5 py-6 text-sm text-muted-foreground">No rows match. Clear the search or pick another filter.</p>}
        {pages > 1 && (
          <div className="flex items-center gap-3 px-5 py-3 text-[13px] text-muted-foreground">
            <span>Rows {at * PAGE + 1} to {at * PAGE + shown.length} of {filtered.length}</span>
            <Button variant="ghost" size="sm" disabled={at === 0} onClick={() => setPage(at - 1)}>Previous</Button>
            <Button variant="ghost" size="sm" disabled={at === pages - 1} onClick={() => setPage(at + 1)}>Next</Button>
          </div>
        )}
        {tagged && <p className="px-5 py-3 text-xs text-muted-foreground">On a tag: <kbd>j</kbd> <kbd>k</kbd> move, <kbd>a</kbd> accept, <kbd>2</kbd> to <kbd>4</kbd> take an alternative, <kbd>g</kbd> gap, <kbd>u</kbd> undo, <kbd>/</kbd> search.</p>}
      </div>

      {notes.length > 0 && (
        <div role="status" aria-label="Last save" className="max-h-28 overflow-y-auto border-t px-5 py-2 text-[13px] text-muted-foreground">
          {notes.map((n, i) => <p key={i}>{n}</p>)}
        </div>
      )}
      {(stagedCount > 0 || saving) && (
        <div className="flex items-center gap-3 border-t bg-background px-5 py-2.5 text-sm" data-testid="unsaved-bar">
          <p role="status" className="min-w-0 flex-1 font-medium">{saving ? 'Saving your decisions…' : `${stagedCount} unsaved ${stagedCount === 1 ? 'decision' : 'decisions'}`}</p>
          <Button variant="ghost" size="sm" disabled={saving || staging.undo.length === 0} onClick={() => dispatch({ type: 'undo' })}><Undo2 aria-hidden /> Undo</Button>
          <Button size="sm" disabled={saving || running} title={running ? 'Wait for the running job to end' : undefined} onClick={() => void save()}>Save decisions</Button>
        </div>
      )}
    </div>
  )
}
