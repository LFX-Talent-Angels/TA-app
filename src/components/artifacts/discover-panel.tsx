import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import { ArrowRight, Loader2 } from 'lucide-react'
import { api } from '@/api/client'
import type { DiscoverRequest, DiscoverResponse } from '@/api/types'
import { ExportMenu } from '@/components/export-menu'
import type { Graph3DHandle } from '@/components/graph-3d'
import { CanvasScope, NodeLink } from '@/components/node-link'
import { DisambiguationPicker } from '@/components/disambiguation-picker'
import { WalkForm } from '@/components/scope-control'
import { Stage3D } from '@/components/stage-3d'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useWorkspace } from '@/components/workspace'
import type { Artifact } from '@/lib/artifacts'
import { artifacts } from '@/lib/artifacts'
import { download, fileName, graphPng, marketCsv, saveFile, toJson } from '@/lib/export'
import { fromDiscover } from '@/lib/graph'
import { buildPicks, guessDetail, summaryDelta, unexpectedConnections } from '@/lib/market'
import { statusLabel, suiteLabel } from '@/lib/suites'

type Pick = { item: string; id: string }

/** Scrolls the panel to `el`. `scrollIntoView` would also scroll the whole app frame. */
function scrollInPanel(el: HTMLElement) {
  for (let box = el.parentElement; box; box = box.parentElement) {
    if (/(auto|scroll)/.test(getComputedStyle(box).overflowY) && box.scrollHeight > box.clientHeight) {
      box.scrollTop += el.getBoundingClientRect().top - box.getBoundingClientRect().top
      return
    }
  }
}
type Params = { depth?: number; breadth?: number; suites?: string[] | null }

function Summary({ d }: { d: DiscoverResponse }) {
  const s = d.summary
  const cells: [string, number][] = [
    ['Items resolved', s.resolved_items], ['Links', s.links], ['Connectors', s.connectors], ['Clusters', s.clusters], ['Not in any taxonomy', s.not_in_any_taxonomy],
  ]
  return (
    <dl aria-label="Summary" className="flex flex-wrap gap-x-6 gap-y-2">
      {cells.map(([k, v]) => (
        <div key={k}>
          <dd className="text-[21px] font-semibold tabular-nums">{v}{k === 'Items resolved' ? <span className="text-sm font-normal text-muted-foreground"> of {s.items}</span> : null}</dd>
          <dt className="text-xs text-muted-foreground">{k}</dt>
        </div>
      ))}
    </dl>
  )
}

function ItemsTable({ d }: { d: DiscoverResponse }) {
  return (
    <div className="overflow-x-auto border-y">
      <table className="w-full text-sm">
        <caption className="sr-only">How each item on your list was matched</caption>
        <thead className="text-left text-xs text-muted-foreground">
          <tr>{['Item', 'Status', 'Resolved in', 'Unclear in', 'Connected'].map((h) => <th key={h} scope="col" className="px-3 py-2 font-medium">{h}</th>)}</tr>
        </thead>
        <tbody className="divide-y">
          {d.items.map((i) => (
            <tr key={i.item}>
              <th scope="row" className="px-3 py-2 text-left font-medium">
                {(() => {
                  const hit = d.resolved.find((r) => r.item === i.item && r.id)
                  return hit?.id ? <NodeLink id={hit.id} label={hit.label ?? i.item} className="text-left font-medium underline-offset-2 hover:underline">{i.item}</NodeLink> : i.item
                })()}
              </th>
              <td className="px-3 py-2"><Badge variant={i.status === 'resolved' ? 'secondary' : 'outline'}>{i.not_in_any_taxonomy ? 'Not in any taxonomy' : statusLabel(i.status === 'resolved' ? 'ok' : i.status)}</Badge></td>
              <td className="px-3 py-2">{i.resolved_in.map(suiteLabel).join(', ') || 'None'}</td>
              <td className="px-3 py-2">{i.unclear_in.map(suiteLabel).join(', ') || 'None'}</td>
              <td className="px-3 py-2">{i.connected ? 'Yes' : 'No'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function Unclear({ d, chosen, setChosen, onRerun, applied, busy }: { d: DiscoverResponse; chosen: Pick[]; setChosen: (c: Pick[]) => void; onRerun: () => void; applied: string[]; busy: boolean }) {
  const byItem = new Map<string, { suite: string; candidates: DiscoverResponse['gaps'][string]['unclear'][number]['candidates'] }[]>()
  for (const [suite, g] of Object.entries(d.gaps)) for (const u of g.unclear) byItem.set(u.item, [...(byItem.get(u.item) ?? []), { suite, candidates: u.candidates }])
  const mine = d.resolved.filter((r) => r.picked && r.id)
  if (byItem.size === 0 && mine.length === 0) return null
  const selected = buildPicks(chosen)
  const fresh = selected.filter((p) => !applied.includes(p)).length
  const changed = fresh > 0 || applied.some((p) => !selected.includes(p))
  const toggle = (item: string, id: string) =>
    setChosen(chosen.some((c) => c.item === item && c.id === id) ? chosen.filter((c) => !(c.item === item && c.id === id)) : [...chosen.filter((c) => !(c.item === item && c.id.split(':')[0] === id.split(':')[0])), { item, id }])
  return (
    <section aria-label="Unclear items" className="space-y-3">
      <h4 className="text-base font-semibold">Help it choose</h4>
      <p className="max-w-2xl text-sm text-muted-foreground">Some items match several records in a taxonomy. Pick the one you mean, then run again.</p>
      {mine.length > 0 && (
        <p className="text-sm" data-testid="applied-picks"><strong>Applied in these results ({mine.length}):</strong> {mine.map((m) => `${m.item} = ${m.label} (${suiteLabel(m.suite)})`).join('; ')}.</p>
      )}
      <ul className="divide-y border-y">
        {[...byItem].map(([item, suites]) => {
          const n = chosen.filter((c) => c.item === item).length
          return (
            <li key={item}>
              <details className="py-2">
                <summary className="cursor-pointer select-none text-sm font-medium">{item} <span className="font-normal text-muted-foreground">unclear in {suites.map((s) => suiteLabel(s.suite)).join(', ')}{n ? ` · ${n} picked` : ''}</span></summary>
                <div className="mt-3 space-y-3">
                  {suites.map((s) => (
                    <DisambiguationPicker
                      key={s.suite}
                      heading={`${suiteLabel(s.suite)}: which one is "${item}"?`}
                      title={`${suiteLabel(s.suite)} for ${item}`}
                      candidates={s.candidates.map((c) => ({ id: c.id, label: c.label, kind: c.kind, suite: s.suite, confidence: c.confidence }))}
                      selectedId={chosen.find((c) => c.item === item && c.id.split(':')[0] === s.suite)?.id ?? ''}
                      onPick={(c) => toggle(item, c.id)}
                      disabled={busy}
                    />
                  ))}
                </div>
              </details>
            </li>
          )
        })}
      </ul>
      <p className="text-sm text-muted-foreground" data-testid="pending-picks">Selected now: {selected.length}{applied.length > 0 ? `, of which ${fresh} not applied yet` : ''}.</p>
      <Button onClick={onRerun} disabled={!changed || busy}>
        {busy && <Loader2 className="animate-spin" aria-hidden />} Re-run with {selected.length} {selected.length === 1 ? 'pick' : 'picks'}{applied.length > 0 && fresh > 0 ? ` (${fresh} new)` : ''}
      </Button>
    </section>
  )
}

function Section({ id, title, why, children, sectionRef }: { id: string; title: string; why: string; children: ReactNode; sectionRef?: RefObject<HTMLElement | null> }) {
  return (
    <section ref={sectionRef} aria-labelledby={id} className="space-y-3 scroll-mt-4">
      <div>
        <h3 id={id} className="text-lg font-semibold">{title}</h3>
        <p className="max-w-2xl text-sm text-muted-foreground">{why}</p>
      </div>
      {children}
    </section>
  )
}

const FIRST = 8

function Unexpected({ d }: { d: DiscoverResponse }) {
  const all = unexpectedConnections(d)
  const [open, setOpen] = useState(false)
  if (all.length === 0) return <p className="text-sm text-muted-foreground">Nothing outside your list ties your items together yet. A wider breadth (Scope) looks further.</p>
  return (
    <>
      <ol className="divide-y border-y">
        {(open ? all : all.slice(0, FIRST)).map((c) => (
          <li key={c.id} className="py-2 text-sm">
            <div className="flex flex-wrap items-center gap-1.5">
              <NodeLink id={c.id} label={c.label} className="font-medium hover:underline">{c.label}</NodeLink>
              <span className="text-xs text-muted-foreground">{c.kind} {'·'} {suiteLabel(c.suite)} {'·'} ties {c.item_count} of your items</span>
              {c.broad && <Badge variant="outline">Broad group</Badge>}
              {c.tool_only && <Badge variant="outline">Through tools only</Badge>}
            </div>
            <p className="mt-0.5 text-xs text-muted-foreground">{c.items.map((i) => i.item).join(', ')}</p>
          </li>
        ))}
      </ol>
      {all.length > FIRST && (
        <Button size="sm" variant="ghost" onClick={() => setOpen(!open)} aria-expanded={open}>
          {open ? 'Show fewer' : `Show all ${all.length}`}
        </Button>
      )}
    </>
  )
}

const VERDICT = {
  confirmed: { label: 'Confirmed', variant: 'secondary' },
  indirect: { label: 'Indirect', variant: 'outline' },
  not_in_graph: { label: 'Not in the graph', variant: 'destructive' },
  unresolved: { label: 'Could not check', variant: 'outline' },
} as const

function Assumptions({ d }: { d: DiscoverResponse }) {
  if (d.guesses.length === 0)
    return <p className="text-sm text-muted-foreground">You gave none. Attach a .csv with a <code>related_to</code> column (for example <code>data analyst,SQL</code>) to check what you assume.</p>
  return (
    <ul className="divide-y border-y">
      {d.guesses.map((g, i) => (
        <li key={i} className="py-2 text-sm">
          {g.item} {'↔'} {g.related_to} <Badge variant={VERDICT[g.verdict].variant} className="ml-1">{VERDICT[g.verdict].label}</Badge>
          <span className="block text-xs text-muted-foreground">{guessDetail(g.detail)}</span>
        </li>
      ))}
    </ul>
  )
}

function Missing({ d }: { d: DiscoverResponse }) {
  const unknown = d.items.filter((i) => i.not_in_any_taxonomy).map((i) => i.item)
  return (
    <dl className="space-y-2 text-sm">
      <div>
        <dt className="font-medium">Connected to nothing else on your list ({d.orphans.length})</dt>
        <dd className="text-muted-foreground">{d.orphans.map((o) => `${o.item}${o.routes_fully_checked ? '' : ' (not every route was checked)'}`).join(', ') || 'None.'}</dd>
      </div>
      <div>
        <dt className="font-medium">Not in any taxonomy ({unknown.length})</dt>
        <dd className="text-muted-foreground">{unknown.join(', ') || 'None.'}</dd>
      </div>
    </dl>
  )
}

function Groupings({ d }: { d: DiscoverResponse }) {
  if (d.clusters.length === 0) return <p className="text-sm text-muted-foreground">No groups yet.</p>
  return (
    <div>
      {d.clusters.map((c) => (
        <div key={c.name} className="border-t py-2 text-sm">
          <p className="font-medium">{c.name} <span className="font-normal text-muted-foreground">({c.size} items)</span></p>
          <p className="mt-1">{c.items.join(', ')}</p>
          <p className="mt-1 text-xs text-muted-foreground">Held together by: {c.connectors.join(', ')}</p>
        </div>
      ))}
    </div>
  )
}

/** The stated ties between the user's own items, and the routes that join them. */
function Between({ d }: { d: DiscoverResponse }) {
  return (
    <details className="border-y py-2">
      <summary className="cursor-pointer select-none text-sm font-medium">
        Between your own items <span className="font-normal text-muted-foreground">{d.links.length} direct {d.links.length === 1 ? 'link' : 'links'}, {d.routes.length} {d.routes.length === 1 ? 'route' : 'routes'}</span>
      </summary>
      <ul className="mt-2 divide-y">
        {d.links.map((l, i) => (
          <li key={i} className="flex flex-wrap items-center gap-x-2 py-1.5 text-sm">
            <NodeLink id={l.a_id} label={l.a} className="font-medium hover:underline">{l.a}</NodeLink>
            <ArrowRight className="size-3.5 text-muted-foreground" aria-hidden />
            <NodeLink id={l.b_id} label={l.b} className="font-medium hover:underline">{l.b}</NodeLink>
            <span className="text-xs text-muted-foreground">{l.relation}{l.strength ? `, ${l.strength}` : ''}{l.suite ? ` · ${suiteLabel(l.suite)}` : ''}</span>
          </li>
        ))}
        {d.routes.map((r, i) => (
          <li key={`r${i}`} className="py-2">
            <p className="mb-1.5 text-sm font-medium">{r.a} {'→'} {r.b} <span className="font-normal text-muted-foreground">{suiteLabel(r.suite)}</span></p>
            <ol className="flex flex-wrap items-center gap-1.5" aria-label={`Route from ${r.a} to ${r.b}`}>
              {r.stops.map((s, j) => (
                <li key={s.id + j} className="flex items-center gap-1.5">
                  {j > 0 && <ArrowRight className="size-3.5 text-muted-foreground" aria-hidden />}
                  <NodeLink id={s.id} label={s.label} className="rounded-md border px-2 py-0.5 text-sm hover:bg-accent">{s.label}</NodeLink>
                </li>
              ))}
            </ol>
            <p className="mt-1.5 text-xs text-muted-foreground">{r.edges} steps{typeof r.score === 'number' ? ` · score ${r.score.toFixed(2)}` : ''}{r.reasons.length ? ` · ${r.reasons.join('; ')}` : ''}</p>
          </li>
        ))}
      </ul>
    </details>
  )
}

function GraphTab({ d, memo, graphRef }: { d: DiscoverResponse; memo: string; graphRef: RefObject<Graph3DHandle | null> }) {
  const [full, setFull] = useState(false)
  const [sel, setSel] = useState<string | null>(null)
  const graph = useMemo(() => fromDiscover(d, full), [d, full])
  const head = (
    <>
      <p className="text-[13px] text-muted-foreground">
        <span data-testid="graph-counts">{graph.nodes.length} nodes, {graph.edges.length} links{full ? '' : `. Showing your items and the connectors; the full result has ${d.nodes.length} nodes.`}</span>
      </p>
      <label className="pointer-events-auto flex w-fit items-center gap-1.5 text-[13px] text-muted-foreground">
        <input type="checkbox" className="size-3.5 accent-foreground" checked={full} onChange={(e) => { setFull(e.target.checked); setSel(null) }} /> Show full graph
      </label>
    </>
  )
  return <Stage3D key={String(full)} memo={`${memo}|${full}`} graph={graph} mode="market" selectedId={sel} onSelect={setSel} head={head} graphRef={graphRef} className="h-[max(26rem,calc(100svh-11rem))]" />
}

/**
 * A discover (market list) artifact. The run that opened the tab is `artifact.discover.output`;
 * re-running (with new picks, or a new depth and breadth) calls the API directly (the other
 * settings come back from the response's own `parameters`, so no original form state needs to
 * survive) and records the new run with `artifacts.setDiscoverRun`, keeping the previous summary
 * as `before` for the delta banner.
 */
export function DiscoverPanel({ artifact }: { artifact: Artifact }) {
  const run = artifact.discover
  const [scopeOpen, setScopeOpen] = useState(false)
  const assumptions = useRef<HTMLElement>(null)
  const toAssumptions = artifact.context?.focus === 'assumptions'
  const [chosen, setChosen] = useState<Pick[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const failed = useRef<Parameters<typeof rerun> | null>(null)
  const { requestComposer } = useWorkspace()
  const drawing = useRef<Graph3DHandle>(null)

  // "Check our assumptions" opens on that section.
  useEffect(() => {
    if (toAssumptions && assumptions.current) scrollInPanel(assumptions.current)
  }, [artifact.id, toAssumptions])

  if (!run) return <p className="text-sm text-muted-foreground">No data for this tab yet.</p>
  const d = run.output as unknown as DiscoverResponse

  /** The request that gives this result, for a re-run or an export. */
  function request(picks: string[], walk: { depth?: number; breadth?: number } = {}): DiscoverRequest {
    const params = d.parameters as Params
    return { items: d.items.map((i) => ({ item: i.item, kind: i.kind, related_to: i.related_to })), picks, depth: walk.depth ?? params.depth, breadth: walk.breadth ?? params.breadth, suites: params.suites ?? undefined }
  }

  async function rerun(picks: string[], walk: { depth?: number; breadth?: number } = {}) {
    const req = request(picks, walk)
    setBusy(true)
    setError(null)
    try {
      const next = await api.discover(req)
      artifacts.setDiscoverRun(artifact.id, { output: next as unknown as Record<string, unknown>, picks, before: d.summary as unknown as Record<string, unknown> })
    } catch (e) {
      failed.current = [picks, walk]
      setError(e instanceof Error ? e.message : 'Could not re-run the list.')
    } finally {
      setBusy(false)
    }
  }

  const before = run.before as unknown as DiscoverResponse['summary'] | undefined
  const delta = before ? summaryDelta(before, d.summary) : null
  const params = d.parameters as Params
  // A re-run is a new graph: it assembles again.
  const key = `${run.picks.join(',')}|${JSON.stringify(d.parameters)}|${d.nodes.length}`

  return (
    <CanvasScope>
      <ExportMenu
        items={() => [
          { label: 'Excel (all sections)', run: async () => download(await api.discoverExport(request(run.picks)), fileName(artifact.title, 'xlsx')) },
          graphPng(drawing, artifact.title, d.nodes.map((n) => n.suite)),
          { label: 'CSV (items, links, connectors)', run: () => saveFile(artifact.title, 'csv', marketCsv(d)) },
          { label: 'JSON', run: () => saveFile(artifact.title, 'json', toJson(d)) },
        ]}
      />
      <div className="space-y-8">
        <div className="space-y-3">
          <div className="flex flex-wrap items-baseline gap-x-3">
            <h2 className="font-serif text-[21px] font-semibold leading-tight">How your list connects</h2>
            <Popover open={scopeOpen} onOpenChange={setScopeOpen}>
              <PopoverTrigger className="rounded px-1 text-[13px] hover:bg-muted aria-expanded:bg-muted">Scope</PopoverTrigger>
              <PopoverContent><WalkForm label="Re-run market list" depth={params.depth} breadth={params.breadth} note="Your picks are kept." busy={busy} onRun={(depth, breadth) => { setScopeOpen(false); void rerun(run.picks, { depth, breadth }) }} /></PopoverContent>
            </Popover>
          </div>
          {delta && (
            <p role="status" data-testid="delta" className="border-l-2 border-foreground pl-3 text-sm font-medium">
              {delta.length ? `Since the last run: ${delta.map((x) => `${x.label} ${x.before} → ${x.after}`).join(', ')}.` : 'Since the last run the totals did not change.'}
            </p>
          )}
          {error && (
            <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-destructive">
              <span>{error}</span>
              <Button size="sm" variant="outline" disabled={busy} onClick={() => failed.current && void rerun(...failed.current)}>Retry</Button>
            </div>
          )}
          {busy && <p role="status" className="text-sm text-muted-foreground">Running again{'\u2026'}</p>}
          <Summary d={d} />
          {d.input_notes.length > 0 && <p className="text-xs text-muted-foreground">{d.input_notes.join('; ')}</p>}
        </div>

        <Section id="dx-unexpected" title="Unexpected connections" why="Things that are not on your list but tie several of your items together.">
          <Unexpected key={key} d={d} />
        </Section>
        <Section id="dx-assumptions" title="Your assumptions checked" why="Each pair you said belongs together, looked up in the graph." sectionRef={assumptions}>
          <Assumptions d={d} />
        </Section>
        <Section id="dx-gaps" title="Gaps" why="What the graph could not tie in, and the names that need your choice.">
          <Missing d={d} />
          <Unclear d={d} chosen={chosen} setChosen={setChosen} onRerun={() => void rerun(buildPicks(chosen))} applied={run.picks} busy={busy} />
        </Section>
        <Section id="dx-groups" title="Possible groupings" why="Groups the graph suggests, not a curriculum.">
          <Groupings d={d} />
        </Section>
        <Section id="dx-graph" title="Graph" why={d.meaning}>
          <Between d={d} />
          <GraphTab key={key} memo={`${artifact.id}|${key}`} d={d} graphRef={drawing} />
        </Section>
        <ItemsTable d={d} />
        <Button size="sm" variant="ghost" onClick={() => requestComposer('connect these: ')}>Start a new market list</Button>
      </div>
    </CanvasScope>
  )
}
