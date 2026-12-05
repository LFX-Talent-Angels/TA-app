import { useMemo, useState } from 'react'
import { ArrowRight, Download, Loader2 } from 'lucide-react'
import { api } from '@/api/client'
import type { DiscoverRequest, DiscoverResponse } from '@/api/types'
import { CanvasScope, NodeLink } from '@/components/node-link'
import { DisambiguationPicker } from '@/components/disambiguation-picker'
import { GraphView } from '@/components/graph-view'
import { KindLegend } from '@/components/kind-legend'
import { NodePanel } from '@/components/node-panel'
import { TabList } from '@/components/tab-list'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useWorkspace } from '@/components/workspace'
import type { Artifact } from '@/lib/artifacts'
import { artifacts } from '@/lib/artifacts'
import { fromDiscover } from '@/lib/graph'
import { buildPicks, download, summaryDelta, toCsv } from '@/lib/market'
import { statusLabel, suiteLabel } from '@/lib/suites'

type Pick = { item: string; id: string }

function Summary({ d }: { d: DiscoverResponse }) {
  const s = d.summary
  const cells: [string, number][] = [
    ['Items resolved', s.resolved_items], ['Links', s.links], ['Connectors', s.connectors], ['Clusters', s.clusters], ['Not in any taxonomy', s.not_in_any_taxonomy],
  ]
  return (
    <dl aria-label="Summary" className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border bg-border @lg:grid-cols-5">
      {cells.map(([k, v]) => (
        <div key={k} className="bg-card p-3">
          <dd className="font-heading text-xl font-semibold tabular-nums">{v}{k === 'Items resolved' ? <span className="text-sm font-normal text-muted-foreground"> of {s.items}</span> : null}</dd>
          <dt className="text-xs text-muted-foreground">{k}</dt>
        </div>
      ))}
    </dl>
  )
}

function ItemsTable({ d }: { d: DiscoverResponse }) {
  return (
    <div className="overflow-x-auto rounded-lg border bg-card">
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
      <h3 className="text-lg font-semibold">Help it choose</h3>
      <p className="max-w-2xl text-sm text-muted-foreground">Some items match several records in a taxonomy. Pick the one you mean, then run again.</p>
      {mine.length > 0 && (
        <p className="text-sm" data-testid="applied-picks"><strong>Applied in these results ({mine.length}):</strong> {mine.map((m) => `${m.item} = ${m.label} (${suiteLabel(m.suite)})`).join('; ')}.</p>
      )}
      <ul className="space-y-2">
        {[...byItem].map(([item, suites]) => {
          const n = chosen.filter((c) => c.item === item).length
          return (
            <li key={item}>
              <details className="rounded-lg border bg-card p-3">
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

function Details({ d }: { d: DiscoverResponse }) {
  return (
    <div className="space-y-8">
      <section aria-label="Direct links" className="space-y-2">
        <h4 className="text-base font-semibold">Direct links ({d.links.length})</h4>
        {d.links.length === 0 ? <p className="text-sm text-muted-foreground">None found.</p> : (
          <ul className="space-y-1.5">
            {d.links.map((l, i) => (
              <li key={i} className="flex flex-wrap items-center gap-x-2 rounded-md border bg-card px-3 py-1.5 text-sm">
                <NodeLink id={l.a_id} label={l.a} className="font-medium hover:underline">{l.a}</NodeLink>
                <ArrowRight className="size-3.5 text-muted-foreground" aria-hidden />
                <NodeLink id={l.b_id} label={l.b} className="font-medium hover:underline">{l.b}</NodeLink>
                <span className="text-xs text-muted-foreground">{l.relation}{l.strength ? `, ${l.strength}` : ''}{l.suite ? ` · ${suiteLabel(l.suite)}` : ''}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section aria-label="Connectors" className="space-y-2">
        <h4 className="text-base font-semibold">Connectors ({d.connectors.length})</h4>
        <ol className="space-y-1.5">
          {d.connectors.map((c) => (
            <li key={c.id} className="rounded-md border bg-card px-3 py-2 text-sm">
              <div className="flex flex-wrap items-center gap-1.5">
                <NodeLink id={c.id} label={c.label} className="font-medium hover:underline">{c.label}</NodeLink>
                <span className="text-xs text-muted-foreground">{c.kind} {'·'} {suiteLabel(c.suite)} {'·'} {c.item_count} items</span>
                {c.broad && <Badge variant="outline">Broad</Badge>}
                {c.tool_only && <Badge variant="outline">Tool only</Badge>}
              </div>
              <p className="mt-0.5 text-xs text-muted-foreground">{c.items.map((i) => i.item).join(', ')}</p>
            </li>
          ))}
        </ol>
      </section>
    </div>
  )
}

function More({ d }: { d: DiscoverResponse }) {
  const verdict = (v: string) => (v === 'confirmed' ? 'secondary' : v === 'unresolved' ? 'default' : 'outline')
  return (
    <div className="space-y-8">
      <section aria-label="Clusters" className="space-y-2">
        <h4 className="text-base font-semibold">Clusters ({d.clusters.length})</h4>
        {d.clusters.length === 0 && <p className="text-sm text-muted-foreground">None.</p>}
        {d.clusters.map((c) => (
          <div key={c.name} className="rounded-md border bg-card p-3 text-sm">
            <p className="font-medium">{c.name} <span className="font-normal text-muted-foreground">({c.size} items)</span></p>
            <p className="mt-1">{c.items.join(', ')}</p>
            <p className="mt-1 text-xs text-muted-foreground">Held together by: {c.connectors.join(', ')}</p>
          </div>
        ))}
      </section>
      <section aria-label="Orphans" className="space-y-2">
        <h4 className="text-base font-semibold">Orphans ({d.orphans.length})</h4>
        {d.orphans.length === 0 ? <p className="text-sm text-muted-foreground">None: every item connects to another.</p> : (
          <ul className="list-disc pl-5 text-sm">{d.orphans.map((o) => <li key={o.item}>{o.item}{o.routes_fully_checked ? '' : ' (not every route was checked)'}</li>)}</ul>
        )}
      </section>
      <section aria-label="Guesses" className="space-y-2">
        <h4 className="text-base font-semibold">Guesses you gave ({d.guesses.length})</h4>
        {d.guesses.length === 0 ? <p className="text-sm text-muted-foreground">None.</p> : (
          <ul className="space-y-1.5">
            {d.guesses.map((g, i) => (
              <li key={i} className="rounded-md border bg-card px-3 py-2 text-sm">
                {g.item} {'→'} {g.related_to} <Badge variant={verdict(g.verdict)} className="ml-1">{g.verdict.replaceAll('_', ' ')}</Badge>
                <span className="block text-xs text-muted-foreground">{g.detail}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}

function RoutesTab({ d }: { d: DiscoverResponse }) {
  if (d.routes.length === 0) return <p className="text-sm text-muted-foreground">No routes between your items.</p>
  return (
    <ul className="space-y-2">
      {d.routes.map((r, i) => (
        <li key={i} className="rounded-lg border bg-card p-3">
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
  )
}

function GraphTab({ d, k }: { d: DiscoverResponse; k: string }) {
  const { requestComposer } = useWorkspace()
  const [full, setFull] = useState(false)
  const [sel, setSel] = useState<string | null>(null)
  const graph = useMemo(() => fromDiscover(d, full), [d, full])
  const node = graph.nodes.find((n) => n.id === sel) ?? null
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground" data-testid="graph-counts">{graph.nodes.length} nodes, {graph.edges.length} links{full ? '' : `. Showing your items and the connectors; the full result has ${d.nodes.length} nodes.`}</p>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" className="size-4 accent-primary" checked={full} onChange={(e) => { setFull(e.target.checked); setSel(null) }} /> Show full graph
        </label>
      </div>
      {full && graph.nodes.length > 150 && <p role="note" className="rounded-md border border-beacon/60 bg-beacon/10 p-3 text-sm">This is a large graph. Labels appear as you zoom in.</p>}
      <div className="grid gap-4 @2xl:grid-cols-[1fr_18rem]">
        <GraphView key={`${k}-${full}`} nodes={graph.nodes} edges={graph.edges} layout="concentric" selectedId={sel} onSelect={setSel} label={`Graph of your list: ${graph.nodes.length} nodes and ${graph.edges.length} links.`} />
        {node ? <NodePanel node={node} onAsk={(n) => requestComposer(`tell me about ${n.label}`, false, { nodeId: n.id, label: n.label })} /> : <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">Select a node to see its details. Thick outlines are your own items.</p>}
      </div>
      <KindLegend kinds={[...new Set(graph.nodes.map((n) => n.kind))]} />
    </div>
  )
}

/**
 * A discover (market list) artifact. The run that opened the tab is `artifact.discover.output`;
 * re-running with picks calls the API directly (depth/breadth/suites come back from the response's
 * own `parameters`, so no original form state needs to survive) and records the new run with
 * `artifacts.setDiscoverRun`, keeping the previous summary as `before` for the delta banner.
 */
export function DiscoverPanel({ artifact }: { artifact: Artifact }) {
  const run = artifact.discover
  const [tab, setTab] = useState<'links' | 'more' | 'routes' | 'graph'>('links')
  const [chosen, setChosen] = useState<Pick[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { requestComposer } = useWorkspace()

  if (!run) return <p className="text-sm text-muted-foreground">No data for this tab yet.</p>
  const d = run.output as unknown as DiscoverResponse

  async function rerun() {
    const picks = buildPicks(chosen)
    const params = d.parameters as { depth?: number; breadth?: number; suites?: string[] | null }
    const req: DiscoverRequest = { items: d.items.map((i) => ({ item: i.item })), picks, depth: params.depth, breadth: params.breadth, suites: params.suites ?? undefined }
    setBusy(true)
    setError(null)
    try {
      const next = await api.discover(req)
      artifacts.setDiscoverRun(artifact.id, { output: next as unknown as Record<string, unknown>, picks, before: d.summary as unknown as Record<string, unknown> })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not re-run with those picks.')
    } finally {
      setBusy(false)
    }
  }

  const before = run.before as unknown as DiscoverResponse['summary'] | undefined
  const delta = before ? summaryDelta(before, d.summary) : null
  const tabs = [['links', 'Links and connectors'], ['more', 'Clusters and gaps'], ['routes', `Routes (${d.routes.length})`], ['graph', 'Graph']] as const
  const key = `${artifact.id}:${run.picks.join(',')}`

  return (
    <CanvasScope>
      <div className="space-y-6">
        {delta && (
          <p role="status" data-testid="delta" className="rounded-lg border border-primary/50 bg-accent p-3 text-sm font-medium">
            {delta.length ? `With your picks: ${delta.map((x) => `${x.label} ${x.before} → ${x.after}`).join(', ')}.` : 'With your picks the totals did not change.'}
          </p>
        )}
        <div className="space-y-3">
          <Summary d={d} />
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => download('market-list.json', JSON.stringify(d, null, 2), 'application/json')}><Download aria-hidden /> Download JSON</Button>
            <Button size="sm" variant="outline" onClick={() => download('market-list.csv', toCsv(d), 'text/csv')}><Download aria-hidden /> Download CSV</Button>
          </div>
          {d.input_notes.length > 0 && <p className="text-xs text-muted-foreground">{d.input_notes.join('; ')}</p>}
        </div>
        <ItemsTable d={d} />
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <Unclear d={d} chosen={chosen} setChosen={setChosen} onRerun={() => void rerun()} applied={run.picks} busy={busy} />
        <section aria-label="Details" className="space-y-4">
          <TabList label="Result views" idPrefix="mt" value={tab} onChange={(t) => setTab(t as typeof tab)} tabs={tabs} />
          <div role="tabpanel" id={`mt-panel-${tab}`} aria-labelledby={`mt-tab-${tab}`}>
            {tab === 'links' && <Details d={d} />}
            {tab === 'more' && <More d={d} />}
            {tab === 'routes' && <RoutesTab d={d} />}
            {tab === 'graph' && <GraphTab d={d} k={key} />}
          </div>
        </section>
        <p className="text-xs text-muted-foreground">{d.meaning}</p>
        <Button size="sm" variant="ghost" onClick={() => requestComposer('connect these: ')}>Start a new market list</Button>
      </div>
    </CanvasScope>
  )
}
