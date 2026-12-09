import { useRef, useState, type ReactNode } from 'react'
import type { PathfindResponse, PathfindSuite, RoadmapResponse } from '@/api/types'
import { CanvasScope, NodeLink } from '@/components/node-link'
import { DisambiguationPicker } from '@/components/disambiguation-picker'
import { ExportMenu } from '@/components/export-menu'
import { FlowView } from '@/components/flow-view'
import { SearchedLine } from '@/components/suite-status'
import { TabList } from '@/components/tab-list'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useWorkspace } from '@/components/workspace'
import { artifacts, domKey, type Artifact } from '@/lib/artifacts'
import { flowItems, pathCsv, pathMarkdown, pathSteps, saveFile, stepTitle, toJson } from '@/lib/export'
import { routesFlow, stepsFlow, type StepInput } from '@/lib/flow-layout'
import { explainReasons, orderNote, RULE, statedBy } from '@/lib/reasons'
import { statusLabel, suiteLabel } from '@/lib/suites'

function Skills({ title, items }: { title: string; items: { id: string; label: string }[] }) {
  return (
    <section aria-label={title}>
      <h4 className="text-sm font-semibold">{title} <span className="font-normal text-muted-foreground">({items.length})</span></h4>
      {items.length === 0 ? (
        <p className="mt-1 text-sm text-muted-foreground">None.</p>
      ) : (
        <ul className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1">
          {items.map((s) => (
            <li key={s.id}>
              <NodeLink id={s.id} label={s.label} className="-mx-1 rounded px-1 font-serif text-[15px] hover:bg-muted">{s.label}</NodeLink>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/** A flow node opens its card, like any node link in the canvas. */
function useOpenNode() {
  const { openCanvas } = useWorkspace()
  return (id: string, label: string) => {
    artifacts.openNode(id, label)
    openCanvas({ focus: true })
  }
}

function Routes({ p, suite, onShowOnMap }: { p: PathfindSuite; suite: string; onShowOnMap: (startId: string, targetId: string) => void }) {
  const [all, setAll] = useState(false)
  const open = useOpenNode()
  const routes = p.routes ?? []
  if (routes.length === 0) return <p className="text-sm text-muted-foreground">No bridging routes found in {suiteLabel(suite)}.</p>
  const shown = all ? routes : routes.slice(0, 5)
  return (
    <div className="space-y-4">
      <p className="text-[13px] text-muted-foreground">Each link is in {suiteLabel(suite)}. Which routes are listed, and their order, is a Talent Angels rule (route-rank-v1).</p>
      <FlowView {...routesFlow(shown)} label={`Routes in ${suiteLabel(suite)}`} note="Which routes are listed, and their order, is a Talent Angels rule (route-rank-v1)." suite={suite} onSelect={open} />
      <ol aria-label="Routes as a list" className="space-y-1.5">
        {shown.map((r, i) => (
          <li key={i} className="text-sm">
            {r.labels.join(' → ')}
            {typeof r.score === 'number' && <span className="ml-2 text-xs text-muted-foreground">Route score {r.score.toFixed(2)}</span>}
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap items-center gap-3">
        {routes.length > 5 && <Button size="sm" variant="outline" onClick={() => setAll((a) => !a)}>{all ? 'Show fewer routes' : `Show all ${routes.length} routes`}</Button>}
        {p.start && p.target && <Button size="sm" variant="outline" onClick={() => onShowOnMap(p.start!.id, p.target!.id)}>Show on map</Button>}
      </div>
    </div>
  )
}

/** The steps of one taxonomy's learning order, as the flow draws them. */
function stepsOf(rm: RoadmapResponse | undefined, p: PathfindSuite, suite: string): StepInput[] {
  const needs = (id: string) =>
    (rm?.steps ?? []).flatMap((s) => s.items).find((i) => i.suite === suite && i.id === id)?.reasons.flatMap((r) => (r.startsWith(`${suite}:needs:`) ? [r.slice(suite.length + 7)] : [])) ?? []
  return pathSteps(rm, p, suite).map((s) => ({
    title: s.title,
    more: s.more,
    items: s.items.map((i) => (i.id ? { id: i.id, label: i.label, needs: needs(i.id) } : { id: `label:${i.label}`, label: i.label, plain: true })),
  }))
}

function OrderFlow({ rm, p, suite }: { rm: RoadmapResponse | undefined; p: PathfindSuite; suite: string }) {
  const open = useOpenNode()
  const steps = stepsOf(rm, p, suite)
  const from = p.start ?? rm?.suites[suite]?.start
  const to = p.target ?? rm?.suites[suite]?.target
  if (!steps.length || !from || !to) return null
  return <FlowView {...stepsFlow(from, to, steps)} label={`Learning order from ${from.label} to ${to.label}`} suite={suite} onSelect={open} />
}

/** The steps as text: reasons and levels, and something to copy. */
function AsList({ children }: { children: ReactNode }) {
  return (
    <details className="border-t pt-3">
      <summary className="cursor-pointer select-none text-sm font-medium">Steps as a list</summary>
      <div className="mt-3">{children}</div>
    </details>
  )
}

function Order({ rm, p, suite, onPick }: { rm: RoadmapResponse | undefined; p: PathfindSuite; suite: string; onPick?: (side: 'from' | 'to', label: string, suite: string) => void }) {
  const rs = rm?.suites[suite]
  const steps = (rm?.steps ?? []).map((s) => ({ ...s, items: s.items.filter((i) => i.suite === suite) })).filter((s) => s.items.length > 0)
  if (rs && rs.status === 'ambiguous' && steps.length === 0 && rs.candidates?.length && onPick) {
    // A roadmap-only tab has no pathfind data, so the picker comes from the roadmap's own candidates.
    return (
      <div className="space-y-3">
        {(['from', 'to'] as const).map((side) => {
          const cs = rs.candidates.filter((c) => (c.side === 'to' ? 'to' : 'from') === side)
          if (!cs.length) return null
          return (
            <div key={side} className="space-y-2">
              <p className="text-sm text-muted-foreground">{suiteLabel(suite)} found several matches for the {side === 'to' ? 'destination' : 'starting job'}.</p>
              <DisambiguationPicker title={`${suiteLabel(suite)} ${side}`} candidates={cs.map((c) => ({ id: c.id, label: c.label, kind: c.kind, suite }))} onPick={(c) => onPick(side, c.label, suite)} />
            </div>
          )
        })}
      </div>
    )
  }
  if (rs && rs.status !== 'ok' && steps.length === 0) {
    return <p className="text-sm text-muted-foreground">{rs.status === 'no_order_data' ? `${suiteLabel(suite)} has no order data, so no learning order is shown.` : `${suiteLabel(suite)}: ${statusLabel(rs.status)}.`}</p>
  }
  if (!rs) {
    const lo = p.learning_order ?? []
    if (lo.length === 0) return <p className="text-sm text-muted-foreground">No learning order for {suiteLabel(suite)}.</p>
    return (
      <div className="space-y-4">
        <OrderFlow rm={rm} p={p} suite={suite} />
        <AsList>
        <ol className="space-y-2">
          {lo.map((s) => (
            <li key={s.step} className="border-t pt-2">
              <h4 className="text-sm font-semibold">Step {s.step}</h4>
              <ul className="mt-1 list-disc pl-5 text-sm">{s.items.map((i) => <li key={i.label}>{i.label}{i.stated && <Badge variant="secondary" className="ml-2">{statedBy(suite)}</Badge>}</li>)}</ul>
              {s.more > 0 && <p className="mt-1 text-xs text-muted-foreground">+{s.more} more not shown</p>}
            </li>
          ))}
        </ol>
        </AsList>
      </div>
    )
  }
  const creds = (rm?.credentials ?? []).filter((c) => c.suite === suite)
  const zone = rm?.job_zone
  return (
    <div className="space-y-4">
      <OrderFlow rm={rm} p={p} suite={suite} />
      <AsList>
      <ol className="space-y-2">
        {steps.map((s) => (
          <li key={s.step} className="border-t pt-2">
            <h4 className="text-sm font-semibold">{stepTitle(s.step, s.name)}</h4>
            <ul className="mt-1.5 space-y-1.5">
              {s.items.map((i) => (
                <li key={i.id} className="text-sm">
                  <NodeLink id={i.id} label={i.label} className="font-medium underline-offset-2 hover:underline">{i.label}</NodeLink>
                  {i.stated_prerequisite && <Badge variant="secondary" className="ml-2">{statedBy(suite)}</Badge>}
                  {i.levels && <span className="ml-2 text-xs text-muted-foreground">level {i.levels.from ?? 'none'} {'→'} {i.levels.to}</span>}
                  {i.reasons.length > 0 && <span className="block text-xs text-muted-foreground">{explainReasons(i.reasons)}</span>}
                </li>
              ))}
            </ul>
            {s.more > 0 && <p className="mt-1.5 text-xs text-muted-foreground">+{s.more} more not shown</p>}
          </li>
        ))}
      </ol>
      </AsList>
      {creds.length > 0 && (
        <section aria-label="Credentials">
          <h4 className="text-sm font-semibold">Credentials</h4>
          <ul className="mt-1 text-sm">
            {creds.map((c) => <li key={c.id}>{c.label}: {[c.entry_education, c.work_experience, c.job_training].filter(Boolean).map(String).join('; ') || 'no details'}</li>)}
          </ul>
        </section>
      )}
      {zone && (zone.from || zone.to) && <p className="text-sm">Job zone: {zone.from ? `${zone.from.label} (zone ${zone.from.zone ?? '?'})` : 'unknown'} {'→'} {zone.to ? `${zone.to.label} (zone ${zone.to.zone ?? '?'})` : 'unknown'}</p>}
      {rm && <p className="text-xs text-muted-foreground">{orderNote(rm.policy)} Solid links: {statedBy(suite)}. Dashed: {RULE}.</p>}
    </div>
  )
}

const VIEWS = [['order', 'Learning order'], ['gap', 'Gap'], ['routes', 'Routes']] as const
type View = (typeof VIEWS)[number][0]

function SuitePath({ suite, p, rm, view: chosen, onView, onPick, onShowOnMap }: {
  suite: string; p: PathfindSuite; rm: RoadmapResponse | undefined
  view: View | null; onView: (v: View) => void
  onPick: (side: 'from' | 'to', label: string, suite: string) => void
  onShowOnMap: (startId: string, targetId: string) => void
}) {
  if (p.status === 'ambiguous' && p.candidates?.length) {
    const side = p.side === 'to' || p.side === 'target' ? 'to' : 'from'
    return (
      <div className="space-y-2">
        <p className="text-sm text-muted-foreground">{suiteLabel(suite)} found several matches for the {side === 'to' ? 'destination' : 'starting job'}.</p>
        <DisambiguationPicker title={suiteLabel(suite)} candidates={p.candidates.map((c) => ({ id: c.id, label: c.label, kind: 'Occupation', suite }))} onPick={(c) => onPick(side, c.label, suite)} />
      </div>
    )
  }
  if (p.status !== 'ok') {
    const msg = p.status === 'not_found' ? `Nothing in ${suiteLabel(suite)} matches one of the jobs.` : `${suiteLabel(suite)}: ${statusLabel(p.status)}.`
    return <p className="text-sm text-muted-foreground">{msg}</p>
  }
  const gap = p.gap
  const ids = `pv-${domKey(suite)}`
  const ordered = stepsOf(rm, p, suite).reduce((n, s) => n + s.items.length, 0)
  const view = chosen ?? (ordered > 0 || !gap ? 'order' : 'gap')
  const missing = gap ? gap.essential.length + gap.optional.length + gap.software.length : 0
  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-serif text-[21px] font-semibold leading-tight">
          {p.start ? <NodeLink id={p.start.id} label={p.start.label} className="rounded hover:underline">{p.start.label}</NodeLink> : null}
          <span className="text-muted-foreground"> to </span>
          {p.target ? <NodeLink id={p.target.id} label={p.target.label} className="rounded hover:underline">{p.target.label}</NodeLink> : null}
        </h2>
        <p className="text-[13px] text-muted-foreground">
          {suiteLabel(suite)}{typeof p.confidence === 'number' ? `, match confidence ${Math.round(p.confidence * 100)}%` : ''}
          {missing > 0 ? `. ${missing} skills in the gap${ordered ? `; ${ordered} are ordered for learning` : ''}.` : ''}
        </p>
      </div>
      <TabList label="Path views" idPrefix={ids} value={view} onChange={(v) => onView(v as View)} tabs={VIEWS} />
      <div role="tabpanel" id={`${ids}-panel-${view}`} aria-labelledby={`${ids}-tab-${view}`}>
      {view === 'gap' && <section aria-label="Skill gap" className="space-y-3">
        <h3 className="text-lg font-semibold">Skill gap</h3>
        {p.gap_too_large && <p role="note" className="border-l-2 border-foreground pl-3 text-sm">The gap is a near-complete retrain between these two jobs.</p>}
        {gap ? (
          <div className="space-y-4">
            <Skills title="Essential" items={gap.essential} />
            <Skills title="Optional" items={gap.optional} />
            <Skills title="Software" items={gap.software} />
          </div>
        ) : <p className="text-sm text-muted-foreground">No skill gap for {suiteLabel(suite)}.</p>}
      </section>}
      {view === 'routes' && <section aria-label="Routes" className="space-y-3">
        <h3 className="text-lg font-semibold">Routes</h3>
        <Routes p={p} suite={suite} onShowOnMap={onShowOnMap} />
      </section>}
      {view === 'order' && <section aria-label="Learning order" className="space-y-3">
        <Order rm={rm} p={p} suite={suite} />
      </section>}
      </div>
    </div>
  )
}

/** The RoadmapResponse-only view: an artifact opened straight from a `/roadmap` chat turn, with
 *  no pathfind data (gap, routes) alongside it, just the learning order per taxonomy. */
function RoadmapOnlyView({ rm }: { rm: RoadmapResponse }) {
  const { requestComposer } = useWorkspace()
  // Only the taxonomy that offered the choice is re-run; the others do not know the picked name.
  const onPick = (side: 'from' | 'to', label: string, suite: string) =>
    requestComposer(`path from ${side === 'from' ? label : rm.from} to ${side === 'to' ? label : rm.to} in ${suiteLabel(suite)}`, true)
  const suites = Object.keys(rm.suites)
  const searched = suites.filter((s) => rm.suites[s].status !== 'not_searched')
  const [tab, setTab] = useState('')
  const active = searched.includes(tab) ? tab : searched[0]
  if (!active) return <p className="text-sm text-muted-foreground">No roadmap data.</p>
  const fakeP: PathfindSuite = { status: 'ok', warnings: [] }
  return (
    <div className="space-y-4">
      {searched.length > 1 && <TabList label="Taxonomy" idPrefix="rm" value={active} onChange={setTab} tabs={searched.map((s) => [s, `${suiteLabel(s)}: ${statusLabel(rm.suites[s].status)}`] as const)} />}
      <div data-suite={active} {...(searched.length > 1 && { role: 'tabpanel', id: `rm-panel-${active}`, 'aria-labelledby': `rm-tab-${active}` })}>
        <Order rm={rm} p={fakeP} suite={active} onPick={onPick} />
      </div>
      <SearchedLine statuses={Object.fromEntries(suites.map((s) => [s, rm.suites[s].status]))} />
    </div>
  )
}

/** A path artifact: `pathfind` and/or `roadmap` output already bound to it by a finished chat
 *  turn (see `fromTurn` in `lib/artifacts`). This panel only renders what is there; it never
 *  fetches anything itself. Asking a fresh question, picking a disambiguation candidate, or
 *  showing a route on the map all go back through chat (`requestComposer`), which produces a new
 *  turn that fills in (or updates) the same tab. */
export function PathPanel({ artifact }: { artifact: Artifact }) {
  const { requestComposer } = useWorkspace()
  const pf = artifact.pathfind as PathfindResponse | null
  const rm = artifact.roadmap as RoadmapResponse | null
  const [tab, setTab] = useState<string | null>(null)
  const [view, setView] = useState<View | null>(null)
  const drawing = useRef<HTMLDivElement>(null)

  if (!pf && !rm) {
    return <p className="text-sm text-muted-foreground">No data for this tab yet.</p>
  }

  const menu = (
    <ExportMenu
      items={() => [
        // The images are of the flow on screen; the text files carry every taxonomy and view.
        ...flowItems(drawing.current, artifact.title, [...(drawing.current?.querySelectorAll<HTMLElement>('[data-suite]') ?? [])].map((e) => e.dataset.suite!)),
        { label: 'Markdown checklist', run: () => saveFile(artifact.title, 'md', pathMarkdown(artifact.title, pf, rm)) },
        { label: 'CSV', run: () => saveFile(artifact.title, 'csv', pathCsv(pf, rm)) },
        { label: 'JSON', run: () => saveFile(artifact.title, 'json', toJson(pf && rm ? { pathfind: pf, roadmap: rm } : (pf ?? rm))) },
      ]}
    />
  )

  if (!pf && rm) {
    return (
      <CanvasScope>
        {menu}
        <div ref={drawing}>
          <RoadmapOnlyView rm={rm} />
        </div>
      </CanvasScope>
    )
  }

  const data = pf!
  const statusFor = (s: string) => data.suites[s]?.status ?? rm?.suites[s]?.status ?? 'ok'
  const allSuites = [...new Set([...Object.keys(data.suites), ...Object.keys(rm?.suites ?? {})])]
  const suiteNames = allSuites.filter((x) => statusFor(x) !== 'not_searched')
  const active = tab && suiteNames.includes(tab)
    ? tab
    : (suiteNames.find((s) => statusFor(s) === 'ambiguous') ?? suiteNames.find((s) => statusFor(s) === 'ok') ?? suiteNames[0])

  const onPick = (side: 'from' | 'to', label: string, suite: string) => {
    const otherLabel = side === 'from' ? data.target : data.start
    const from = side === 'from' ? label : otherLabel
    const to = side === 'to' ? label : otherLabel
    requestComposer(`path from ${from} to ${to} in ${suiteLabel(suite)}`, true)
  }

  return (
    <CanvasScope>
      {menu}
      <div ref={drawing} className="space-y-5">
        {active && (
          <div className="space-y-5">
            {suiteNames.length > 1 && <TabList
              label="Taxonomy"
              idPrefix={`path-${domKey(artifact.id)}`}
              value={active}
              onChange={setTab}
              tabs={suiteNames.map((x) => [x, `${suiteLabel(x)}: ${statusLabel(statusFor(x))}`] as const)}
            />}
            <div data-suite={active} {...(suiteNames.length > 1 && { role: 'tabpanel', id: `path-${domKey(artifact.id)}-panel-${active}`, 'aria-labelledby': `path-${domKey(artifact.id)}-tab-${active}` })}>
              <SuitePath
                suite={active}
                p={data.suites[active] ?? { status: statusFor(active), warnings: [] }}
                rm={rm ?? undefined}
                view={view}
                onView={setView}
                onPick={onPick}
                onShowOnMap={(startId, targetId) => requestComposer(`/map --route ${startId} | ${targetId}`, true)}
              />
            </div>
            <SearchedLine statuses={Object.fromEntries(allSuites.map((x) => [x, statusFor(x)]))} />
            <p className="text-xs text-muted-foreground">{data.meaning}</p>
          </div>
        )}
      </div>
    </CanvasScope>
  )
}
