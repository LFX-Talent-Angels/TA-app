import { useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router'
import { ArrowRight, Loader2 } from 'lucide-react'
import { api } from '@/api/client'
import type { PathfindSuite, RoadmapResponse } from '@/api/types'
import { DisambiguationPicker } from '@/components/disambiguation-picker'
import { ALL_SUITES, SuiteCheckboxes, suitesParam } from '@/components/suite-checkboxes'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useAsync } from '@/hooks/use-async'
import { nodeHref, statusLabel, suiteLabel } from '@/lib/suites'

interface Query { from: string; to: string; suites: string[] }

function PathForm({ q, onRun }: { q: Query; onRun: (q: Query) => void }) {
  const [v, setV] = useState(q)
  const ok = v.from.trim() && v.to.trim()
  return (
    <form onSubmit={(e: FormEvent) => { e.preventDefault(); if (ok) onRun(v) }} className="space-y-4 rounded-lg border bg-card p-4">
      <div className="grid gap-3 md:grid-cols-2">
        <div>
          <label htmlFor="path-from" className="text-sm font-medium">From</label>
          <Input id="path-from" value={v.from} onChange={(e) => setV({ ...v, from: e.target.value })} placeholder="the job you have, or a node id" autoComplete="off" />
        </div>
        <div>
          <label htmlFor="path-to" className="text-sm font-medium">To</label>
          <Input id="path-to" value={v.to} onChange={(e) => setV({ ...v, to: e.target.value })} placeholder="the job you want, or a node id" autoComplete="off" />
        </div>
      </div>
      <SuiteCheckboxes value={v.suites} onChange={(suites) => setV({ ...v, suites })} />
      <Button type="submit" disabled={!ok}>Find the path</Button>
    </form>
  )
}

function Skills({ title, items }: { title: string; items: { id: string; label: string }[] }) {
  return (
    <section aria-label={title}>
      <h4 className="text-sm font-semibold">{title} <span className="font-normal text-muted-foreground">({items.length})</span></h4>
      {items.length === 0 ? (
        <p className="mt-1 text-sm text-muted-foreground">None.</p>
      ) : (
        <ul className="mt-1.5 flex flex-wrap gap-1.5">
          {items.map((s) => (
            <li key={s.id}>
              <Link to={nodeHref(s.id)} className="rounded-full border bg-card px-2.5 py-0.5 text-sm hover:border-primary hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring">{s.label}</Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function Routes({ p, suite }: { p: PathfindSuite; suite: string }) {
  const [all, setAll] = useState(false)
  const routes = p.routes ?? []
  if (routes.length === 0) return <p className="text-sm text-muted-foreground">No bridging routes found in {suiteLabel(suite)}.</p>
  const shown = all ? routes : routes.slice(0, 5)
  const map = p.start && p.target ? `/map?route_from=${encodeURIComponent(p.start.id)}&route_to=${encodeURIComponent(p.target.id)}&suites=${suite}` : null
  return (
    <div className="space-y-3">
      <ul className="space-y-2">
        {shown.map((r, i) => (
          <li key={i} className="rounded-lg border bg-card p-3">
            <ol className="flex flex-wrap items-center gap-1.5" aria-label={`Route ${i + 1}`}>
              {r.labels.map((l, j) => (
                <li key={j} className="flex items-center gap-1.5">
                  {j > 0 && <ArrowRight className="size-3.5 text-muted-foreground" aria-hidden />}
                  <Link to={nodeHref(r.node_ids[j])} className={`rounded-md border px-2 py-0.5 text-sm hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring ${j === 0 || j === r.labels.length - 1 ? 'border-primary font-medium' : ''}`}>{l}</Link>
                </li>
              ))}
            </ol>
            {typeof r.score === 'number' && <p className="mt-1.5 text-xs text-muted-foreground">Route score {r.score.toFixed(2)} (route-rank-v1)</p>}
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-3">
        {routes.length > 5 && <Button size="sm" variant="outline" onClick={() => setAll((a) => !a)}>{all ? 'Show fewer routes' : `Show all ${routes.length} routes`}</Button>}
        {map && <Link to={map} className="text-sm font-medium underline underline-offset-2">Show on map</Link>}
      </div>
    </div>
  )
}

function Order({ rm, rmLoading, rmError, p, suite }: { rm: RoadmapResponse | undefined; rmLoading: boolean; rmError?: string; p: PathfindSuite; suite: string }) {
  if (rmLoading) return <p role="status" className="text-sm text-muted-foreground">Loading the learning order{'…'}</p>
  const rs = rm?.suites[suite]
  const steps = (rm?.steps ?? []).map((s) => ({ ...s, items: s.items.filter((i) => i.suite === suite) })).filter((s) => s.items.length > 0)
  if (rs && rs.status !== 'ok' && steps.length === 0) {
    return <p className="text-sm text-muted-foreground">{rs.status === 'no_order_data' ? `${suiteLabel(suite)} has no order data, so no learning order is shown.` : `${suiteLabel(suite)}: ${statusLabel(rs.status)}.`}</p>
  }
  if (!rs) {
    // Roadmap unavailable: fall back to the order pathfind itself returns.
    const lo = p.learning_order ?? []
    return (
      <div className="space-y-2">
        {rmError && <p className="text-sm text-destructive">Roadmap unavailable: {rmError}. Showing the order from the path search.</p>}
        {lo.length === 0 && <p className="text-sm text-muted-foreground">No learning order for {suiteLabel(suite)}.</p>}
        <ol className="space-y-2">
          {lo.map((s) => (
            <li key={s.step} className="rounded-lg border bg-card p-3">
              <h4 className="text-sm font-semibold">Step {s.step}</h4>
              <ul className="mt-1 list-disc pl-5 text-sm">{s.items.map((i) => <li key={i.label}>{i.label}{i.stated && <Badge variant="secondary" className="ml-2">stated prerequisite</Badge>}</li>)}</ul>
              {s.more > 0 && <p className="mt-1 text-xs text-muted-foreground">+{s.more} more not shown</p>}
            </li>
          ))}
        </ol>
      </div>
    )
  }
  const creds = (rm?.credentials ?? []).filter((c) => c.suite === suite)
  const zone = rm?.job_zone
  return (
    <div className="space-y-3">
      <ol className="space-y-2">
        {steps.map((s) => (
          <li key={s.step} className="rounded-lg border bg-card p-3">
            <h4 className="text-sm font-semibold">Step {s.step}{s.name && !/^step\s*\d+$/i.test(s.name) ? `: ${s.name}` : ''}</h4>
            <ul className="mt-1.5 space-y-1.5">
              {s.items.map((i) => (
                <li key={i.id} className="text-sm">
                  <Link to={nodeHref(i.id)} className="font-medium underline-offset-2 hover:underline">{i.label}</Link>
                  {i.stated_prerequisite && <Badge variant="secondary" className="ml-2">Stated prerequisite</Badge>}
                  {i.levels && <span className="ml-2 text-xs text-muted-foreground">level {i.levels.from ?? 'none'} {'→'} {i.levels.to}</span>}
                  {i.reasons.length > 0 && <span className="block text-xs text-muted-foreground">{i.reasons.join('; ')}</span>}
                </li>
              ))}
            </ul>
            {s.more > 0 && <p className="mt-1.5 text-xs text-muted-foreground">+{s.more} more not shown</p>}
          </li>
        ))}
      </ol>
      {creds.length > 0 && (
        <section aria-label="Credentials">
          <h4 className="text-sm font-semibold">Credentials</h4>
          <ul className="mt-1 text-sm">
            {creds.map((c) => (
              <li key={c.id}>{c.label}: {[c.entry_education, c.work_experience, c.job_training].filter(Boolean).map(String).join('; ') || 'no details'}</li>
            ))}
          </ul>
        </section>
      )}
      {zone && (zone.from || zone.to) && (
        <p className="text-sm">Job zone: {zone.from ? `${zone.from.label} (zone ${zone.from.zone ?? '?'})` : 'unknown'} {'→'} {zone.to ? `${zone.to.label} (zone ${zone.to.zone ?? '?'})` : 'unknown'}</p>
      )}
      {rm && <p className="text-xs text-muted-foreground">{rm.meaning}</p>}
    </div>
  )
}

function SuitePath({ suite, p, rm, rmLoading, rmError, setSide }: { suite: string; p: PathfindSuite; rm: RoadmapResponse | undefined; rmLoading: boolean; rmError?: string; setSide: (side: 'from' | 'to', id: string) => void }) {
  if (p.status === 'ambiguous' && p.candidates?.length) {
    const side = p.side === 'to' || p.side === 'target' ? 'to' : 'from'
    return (
      <div className="space-y-2">
        <p className="text-sm text-muted-foreground">{suiteLabel(suite)} found several matches for the {side === 'to' ? 'destination' : 'starting job'}.</p>
        <DisambiguationPicker title={suiteLabel(suite)} candidates={p.candidates.map((c) => ({ id: c.id, label: c.label, kind: 'Occupation', suite }))} onPick={(c) => setSide(side, c.id)} />
      </div>
    )
  }
  if (p.status !== 'ok') {
    const msg = p.status === 'not_found' ? `Nothing in ${suiteLabel(suite)} matches one of the jobs.` : `${suiteLabel(suite)}: ${statusLabel(p.status)}.`
    return <p className="text-sm text-muted-foreground">{msg}</p>
  }
  const gap = p.gap
  return (
    <div className="space-y-8">
      <p className="text-sm">
        <Link to={p.start ? nodeHref(p.start.id) : '#'} className="font-medium underline-offset-2 hover:underline">{p.start?.label}</Link>
        <ArrowRight className="mx-2 inline size-4 text-muted-foreground" aria-hidden />
        <Link to={p.target ? nodeHref(p.target.id) : '#'} className="font-medium underline-offset-2 hover:underline">{p.target?.label}</Link>
        {typeof p.confidence === 'number' && <span className="ml-2 text-xs text-muted-foreground">match confidence {Math.round(p.confidence * 100)}%</span>}
      </p>
      <section aria-label="Skill gap" className="space-y-3">
        <h3 className="text-xl font-semibold">Skill gap</h3>
        {p.gap_too_large && <p role="note" className="rounded-md border border-beacon/60 bg-beacon/10 p-3 text-sm">The gap is a near-complete retrain between these two jobs.</p>}
        {gap ? (
          <div className="space-y-4">
            <Skills title="Essential" items={gap.essential} />
            <Skills title="Optional" items={gap.optional} />
            <Skills title="Software" items={gap.software} />
          </div>
        ) : <p className="text-sm text-muted-foreground">No skill gap for {suiteLabel(suite)}.</p>}
      </section>
      <section aria-label="Routes" className="space-y-3">
        <h3 className="text-xl font-semibold">Routes</h3>
        <Routes p={p} suite={suite} />
      </section>
      <section aria-label="Learning order" className="space-y-3">
        <h3 className="text-xl font-semibold">Learning order</h3>
        <Order rm={rm} rmLoading={rmLoading} rmError={rmError} p={p} suite={suite} />
      </section>
    </div>
  )
}

export function PathPage() {
  const [params, setParams] = useSearchParams()
  const q: Query = { from: params.get('from') ?? '', to: params.get('to') ?? '', suites: params.get('suites')?.split(',').filter(Boolean) ?? ALL_SUITES }
  const req = q.from && q.to ? { from: q.from, to: q.to, suites: suitesParam(q.suites) } : null
  const reqKey = JSON.stringify(req)
  const path = useAsync((s) => (req ? api.pathfind(req, s) : Promise.resolve(null)), reqKey)
  const roadmap = useAsync((s) => (req ? api.roadmap(req, s) : Promise.resolve(null)), reqKey)
  const [tab, setTab] = useState<string | null>(null)

  const go = (n: Query) => {
    const next = new URLSearchParams({ from: n.from.trim(), to: n.to.trim() })
    if (suitesParam(n.suites)) next.set('suites', n.suites.join(','))
    setParams(next)
  }
  const suites = path.data ? Object.keys(path.data.suites) : []
  const active = tab && suites.includes(tab) ? tab : (suites.find((s) => path.data?.suites[s].status === 'ok') ?? suites[0])

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-3xl font-semibold">Path</h1>
        <p className="mt-2 max-w-2xl text-muted-foreground">Pick the job you have and the one you want. See the skill gap, the routes between them and a learning order. This is graph data, not career advice.</p>
      </header>
      <PathForm key={reqKey} q={q} onRun={go} />

      {path.loading && req && <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" aria-hidden /> Finding paths{'…'}</p>}
      {path.error && (
        <div role="alert" className="flex items-center gap-3 text-sm text-destructive">{path.error} <Button size="sm" variant="outline" onClick={path.retry}>Retry</Button></div>
      )}

      {path.data && active && (
        <div className="space-y-5">
          <div role="tablist" aria-label="Taxonomy" className="flex flex-wrap gap-1.5">
            {suites.map((s) => (
              <button
                key={s}
                role="tab"
                id={`tab-${s}`}
                aria-selected={s === active}
                aria-controls={`panel-${s}`}
                onClick={() => setTab(s)}
                className="rounded-md border px-3 py-1.5 text-sm hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring aria-selected:border-primary aria-selected:bg-primary aria-selected:text-primary-foreground"
              >
                {suiteLabel(s)} <span className="text-xs opacity-80">{statusLabel(path.data!.suites[s].status)}</span>
              </button>
            ))}
          </div>
          <div role="tabpanel" id={`panel-${active}`} aria-labelledby={`tab-${active}`}>
            <SuitePath
              suite={active}
              p={path.data.suites[active]}
              rm={roadmap.data ?? undefined}
              rmLoading={roadmap.loading}
              rmError={roadmap.error}
              setSide={(side, id) => go({ ...q, [side]: id })}
            />
          </div>
          <p className="text-xs text-muted-foreground">{path.data.meaning}</p>
        </div>
      )}
    </div>
  )
}
