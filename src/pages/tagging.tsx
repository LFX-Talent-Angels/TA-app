import { useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router'
import { Loader2 } from 'lucide-react'
import { api, ApiError } from '@/api/client'
import type { JobState, RunSummary } from '@/api/types'
import { ScopeControl } from '@/components/scope-control'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useJob } from '@/hooks/use-job'
import { suitesParam, useScope } from '@/lib/scope'
import { shouldPoll } from '@/lib/jobs'
import { suiteLabel } from '@/lib/suites'

const fileName = (p: string) => p.split(/[\\/]/).filter(Boolean).pop() ?? p

function startError(e: unknown): string {
  if (!(e instanceof ApiError)) return e instanceof Error ? e.message : 'Could not start the job.'
  if (e.status === 403) return 'Starting jobs is switched off on this server. The operator must set TA_JOBS_ENABLED=1 where the API runs, then restart it.'
  if (e.status === 409) return 'Another tag job is still running on the server. Wait for it to end, or cancel it, then try again.'
  if (e.status === 404) return `The server could not find that project folder (${e.message}). The path is relative to the server's TA_TAG_ROOT.`
  if (e.status === 422) return `The server refused these settings: ${e.message}`
  if (e.status === 0) return e.message
  return e.message
}

function Result({ s, job }: { s: RunSummary; job: JobState }) {
  const suites = Object.keys(s.counts)
  const statuses = [...new Set(suites.flatMap((x) => Object.keys(s.counts[x])))]
  const stats: [string, string][] = [
    ['Units', String(s.units)], ['Reused', String(s.reused)], ['Searched', String(s.searched)], ['Model calls', String(s.model_calls)],
    ['Cost', s.cost_usd === null ? 'Not reported' : `$${s.cost_usd.toFixed(2)}`], ['Time', `${s.seconds.toFixed(1)} s`],
  ]
  return (
    <section aria-label="Result" className="space-y-5">
      <h2 className="text-xl font-semibold">Summary for {fileName(s.project)}</h2>
      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border bg-border sm:grid-cols-6">
        {stats.map(([k, v]) => (
          <div key={k} className="bg-card p-3"><dd className="font-heading text-xl font-semibold tabular-nums">{v}</dd><dt className="text-xs text-muted-foreground">{k}</dt></div>
        ))}
      </dl>
      <div className="overflow-x-auto rounded-lg border bg-card">
        <table className="w-full text-sm">
          <caption className="sr-only">Units by taxonomy and verdict</caption>
          <thead className="text-left text-xs text-muted-foreground">
            <tr><th scope="col" className="px-3 py-2 font-medium">Taxonomy</th>{statuses.map((x) => <th key={x} scope="col" className="px-3 py-2 font-medium capitalize">{x.replaceAll('_', ' ')}</th>)}</tr>
          </thead>
          <tbody className="divide-y">
            {suites.map((x) => (
              <tr key={x}><th scope="row" className="px-3 py-2 text-left font-medium">{suiteLabel(x)}</th>{statuses.map((st) => <td key={st} className="px-3 py-2 tabular-nums">{s.counts[x][st] ?? 0}</td>)}</tr>
            ))}
          </tbody>
        </table>
      </div>
      {s.warnings.length > 0 && <ul className="list-disc pl-5 text-sm">{s.warnings.map((w) => <li key={w}>{w}</li>)}</ul>}
      <div>
        <h3 className="text-sm font-semibold">Output files</h3>
        {s.outputs.length === 0 ? <p className="mt-1 text-sm text-muted-foreground">None reported.</p> : <ul className="mt-1 list-disc pl-5 text-sm">{s.outputs.map((o) => <li key={o}>{fileName(o)}</li>)}</ul>}
        <p className="mt-2 text-xs text-muted-foreground">Download from the browser is coming. The files are on the server in {fileName(s.project)}/out/. Job {job.id}.</p>
      </div>
    </section>
  )
}

export function TaggingPage() {
  const [params, setParams] = useSearchParams()
  const jobId = params.get('job')
  const { job, error: pollError, set } = useJob(jobId)
  const [path, setPath] = useState('')
  const [profile, setProfile] = useState('generic')
  const [rows, setRows] = useState('')
  const [limit, setLimit] = useState('')
  const scope = useScope()
  const [suites, setSuites] = useState<string[]>(scope)
  const [useModel, setUseModel] = useState(false)
  const [starting, setStarting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [cancelling, setCancelling] = useState(false)

  const rowsBad = rows !== '' && !/^[\w.,\- ]+$/.test(rows)
  const limitBad = limit !== '' && !(Number.isInteger(Number(limit)) && Number(limit) >= 1)
  const running = job ? shouldPoll(job) : jobId !== null && !pollError

  async function start(e: FormEvent) {
    e.preventDefault()
    if (!path.trim() || rowsBad || limitBad) return
    setStarting(true)
    setError(null)
    try {
      const input: Record<string, unknown> = { path: path.trim(), no_llm: !useModel }
      if (profile.trim()) input.profile = profile.trim()
      if (rows.trim()) input.rows = rows.trim()
      if (limit) input.limit = Number(limit)
      const s = suitesParam(suites)
      if (s) input.suites = s
      const j = await api.startJob({ capability: 'tag', input })
      set(j)
      setParams({ job: j.id }, { replace: true })
    } catch (err) {
      setError(startError(err))
    } finally {
      setStarting(false)
    }
  }

  async function cancel() {
    if (!job) return
    setCancelling(true)
    try {
      set(await api.cancelJob(job.id))
    } catch (err) {
      setError(startError(err))
    } finally {
      setCancelling(false)
    }
  }

  const pct = job?.step && job.step.total > 0 ? Math.round((job.step.done / job.step.total) * 100) : 0
  const summary = job?.result?.output as RunSummary | null | undefined

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-3xl font-semibold">Tagging</h1>
        <p className="mt-2 max-w-2xl text-muted-foreground">Tag the rows of a curriculum or job list against the taxonomies, follow the progress, and read the summary. Needs a project folder already on the server.</p>
      </header>

      <form onSubmit={(e) => void start(e)} className="space-y-4 rounded-lg border bg-card p-4">
        <div className="grid gap-3 md:grid-cols-2">
          <div className="md:col-span-2">
            <label htmlFor="tg-path" className="text-sm font-medium">Project folder</label>
            <Input id="tg-path" value={path} onChange={(e) => setPath(e.target.value)} placeholder="uca-curriculum…" autoComplete="off" aria-describedby="tg-path-h" />
            <p id="tg-path-h" className="mt-1 text-xs text-muted-foreground">Relative to the server&rsquo;s TA_TAG_ROOT. Uploading a file from here is not available yet.</p>
          </div>
          <div>
            <label htmlFor="tg-profile" className="text-sm font-medium">Profile</label>
            <Input id="tg-profile" value={profile} onChange={(e) => setProfile(e.target.value)} autoComplete="off" />
          </div>
          <div>
            <label htmlFor="tg-rows" className="text-sm font-medium">Rows (optional)</label>
            <Input id="tg-rows" value={rows} onChange={(e) => setRows(e.target.value)} placeholder="15-17…" autoComplete="off" aria-invalid={rowsBad} aria-describedby="tg-rows-h" />
            <p id="tg-rows-h" className={`mt-1 text-xs ${rowsBad ? 'text-destructive' : 'text-muted-foreground'}`}>{rowsBad ? 'Use numbers, ranges and commas, like 15-17,20.' : 'Like 15-17 or 66-91,100.'}</p>
          </div>
          <div>
            <label htmlFor="tg-limit" className="text-sm font-medium">Limit (optional)</label>
            <Input id="tg-limit" inputMode="numeric" value={limit} onChange={(e) => setLimit(e.target.value)} placeholder="Tag at most this many units…" autoComplete="off" aria-invalid={limitBad} />
            {limitBad && <p className="mt-1 text-xs text-destructive">Use a whole number of 1 or more.</p>}
          </div>
        </div>
        <ScopeControl value={suites} onChange={setSuites} />
        <div>
          <label className="flex items-center gap-2 text-sm font-medium">
            <input type="checkbox" className="size-4 accent-primary" checked={useModel} onChange={(e) => setUseModel(e.target.checked)} aria-describedby="tg-model-h" /> Use the model
          </label>
          <p id="tg-model-h" className="mt-1 text-xs text-muted-foreground">Off: search only, free and instant. On: about one model call per unit and taxonomy, which costs money, and the server must allow it. Try a small limit first.</p>
        </div>
        <Button type="submit" disabled={!path.trim() || rowsBad || limitBad || starting || running}>
          {starting && <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden />} Start tagging
        </Button>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </form>

      {pollError && <p role="alert" className="text-sm text-destructive">{pollError}</p>}

      {job && (
        <section aria-label="Job" className="space-y-3 rounded-lg border bg-card p-4">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={job.status === 'done' ? 'secondary' : job.status === 'running' ? 'default' : 'outline'} data-testid="job-status">{job.status}</Badge>
            <span className="text-sm text-muted-foreground">Job {job.id}</span>
            {job.status === 'running' && <Button size="sm" variant="outline" className="ml-auto" onClick={() => void cancel()} disabled={cancelling}>Cancel</Button>}
          </div>
          {job.step && (
            <div>
              <div className="mb-1 flex justify-between text-sm"><span>{job.step.label}</span><span className="tabular-nums">{job.step.done} of {job.step.total}</span></div>
              <div role="progressbar" aria-label={job.step.label} aria-valuemin={0} aria-valuemax={job.step.total} aria-valuenow={job.step.done} className="h-2 overflow-hidden rounded-full bg-muted">
                <div className="h-full bg-primary transition-[width] duration-500 motion-reduce:transition-none" style={{ width: `${pct}%` }} />
              </div>
            </div>
          )}
          {job.progress.length > 0 && <ul aria-live="polite" className="text-xs text-muted-foreground">{job.progress.slice(-5).map((l, i) => <li key={i}>{l}</li>)}</ul>}
          {job.status === 'failed' && <p role="alert" className="text-sm text-destructive">{job.result?.error ?? 'The job failed.'}</p>}
          {job.status === 'cancelled' && <p className="text-sm text-muted-foreground">Cancelled. Units already tagged are kept on the server.</p>}
          {job.status === 'interrupted' && <p className="text-sm text-muted-foreground">The server stopped while this job was running.</p>}
          {job.status === 'not_found' && <p className="text-sm text-muted-foreground">The server has no job with this id. It may have restarted.</p>}
        </section>
      )}
      {job && summary && <Result s={summary} job={job} />}
    </div>
  )
}
