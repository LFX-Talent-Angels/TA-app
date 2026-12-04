import { useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router'
import { ArrowRight, Download, Upload } from 'lucide-react'
import { api } from '@/api/client'
import type { DiscoverRequest, DiscoverResponse } from '@/api/types'
import { DisambiguationPicker } from '@/components/disambiguation-picker'
import { Elapsed } from '@/components/elapsed'
import { GraphView } from '@/components/graph-view'
import { KindLegend } from '@/components/kind-legend'
import { NodePanel } from '@/components/node-panel'
import { TabList } from '@/components/tab-list'
import { ScopeControl } from '@/components/scope-control'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useAsync } from '@/hooks/use-async'
import { suitesParam, useScope } from '@/lib/scope'
import { fromDiscover } from '@/lib/graph'
import { buildPicks, download, EXAMPLE_ITEMS, MAX_ITEMS, parseItems, summaryDelta, toCsv } from '@/lib/market'
import { nodeHref, statusLabel, suiteLabel } from '@/lib/suites'

interface Run { items: string[]; depth: number; breadth: number; suites: string[]; picks: string[] }
type Pick = { item: string; id: string }

const clamp = (v: string, d: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(Number(v)) || d))

function Summary({ d }: { d: DiscoverResponse }) {
  const s = d.summary
  const cells: [string, number][] = [
    ['Items resolved', s.resolved_items], ['Links', s.links], ['Connectors', s.connectors], ['Clusters', s.clusters], ['Not in any taxonomy', s.not_in_any_taxonomy],
  ]
  return (
    <dl aria-label="Summary" className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border bg-border sm:grid-cols-5">
      {cells.map(([k, v]) => (
        <div key={k} className="bg-card p-3">
          <dd className="font-heading text-2xl font-semibold tabular-nums">{v}{k === 'Items resolved' ? <span className="text-base font-normal text-muted-foreground"> of {s.items}</span> : null}</dd>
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
              <th scope="row" className="px-3 py-2 text-left font-medium">{i.item}</th>
              <td className="px-3 py-2">
                <Badge variant={i.status === 'resolved' ? 'secondary' : 'outline'}>{i.not_in_any_taxonomy ? 'Not in any taxonomy' : statusLabel(i.status === 'resolved' ? 'ok' : i.status)}</Badge>
              </td>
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

function Unclear({ d, chosen, setChosen, onRerun, applied }: { d: DiscoverResponse; chosen: Pick[]; setChosen: (c: Pick[]) => void; onRerun: () => void; applied: string[] }) {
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
      <h2 className="text-xl font-semibold">Help it choose</h2>
      <p className="max-w-2xl text-sm text-muted-foreground">
        Some items match several records in a taxonomy. Talent Angels does not guess: pick the one you mean, then run again. You can leave any of them unpicked.
      </p>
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
                    />
                  ))}
                </div>
              </details>
            </li>
          )
        })}
      </ul>
      <p className="text-sm text-muted-foreground" data-testid="pending-picks">Selected now: {selected.length}{applied.length > 0 ? `, of which ${fresh} not applied yet` : ''}.</p>
      <Button onClick={onRerun} disabled={!changed}>Re-run with {selected.length} {selected.length === 1 ? 'pick' : 'picks'}{applied.length > 0 && fresh > 0 ? ` (${fresh} new)` : ''}</Button>
    </section>
  )
}

function Details({ d }: { d: DiscoverResponse }) {
  return (
    <div className="space-y-10">
      <section aria-label="Direct links" className="space-y-2">
        <h3 className="text-lg font-semibold">Direct links ({d.links.length})</h3>
        <p className="text-sm text-muted-foreground">Pairs of your items that are linked in a taxonomy.</p>
        {d.links.length === 0 ? <p className="text-sm text-muted-foreground">None found.</p> : (
          <ul className="space-y-1.5">
            {d.links.map((l, i) => (
              <li key={i} className="flex flex-wrap items-center gap-x-2 rounded-md border bg-card px-3 py-1.5 text-sm">
                <Link to={nodeHref(l.a_id)} className="font-medium hover:underline">{l.a}</Link>
                <ArrowRight className="size-3.5 text-muted-foreground" aria-hidden />
                <Link to={nodeHref(l.b_id)} className="font-medium hover:underline">{l.b}</Link>
                <span className="text-xs text-muted-foreground">{l.relation}{l.strength ? `, ${l.strength}` : ''}{l.suite ? ` · ${suiteLabel(l.suite)}` : ''}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-label="Connectors" className="space-y-2">
        <h3 className="text-lg font-semibold">Connectors ({d.connectors.length})</h3>
        <p className="text-sm text-muted-foreground">Nodes that several of your items lead to, ranked as returned. Broad ones touch many things, so they say less.</p>
        <ol className="space-y-1.5">
          {d.connectors.map((c) => (
            <li key={c.id} className="rounded-md border bg-card px-3 py-2 text-sm">
              <div className="flex flex-wrap items-center gap-1.5">
                <Link to={nodeHref(c.id)} className="font-medium hover:underline">{c.label}</Link>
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
    <div className="space-y-10">
      <section aria-label="Clusters" className="space-y-2">
        <h3 className="text-lg font-semibold">Clusters ({d.clusters.length})</h3>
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
        <h3 className="text-lg font-semibold">Orphans ({d.orphans.length})</h3>
        <p className="text-sm text-muted-foreground">Items that connect to nothing else on your list.</p>
        {d.orphans.length === 0 ? <p className="text-sm text-muted-foreground">None: every item connects to another.</p> : (
          <ul className="list-disc pl-5 text-sm">{d.orphans.map((o) => <li key={o.item}>{o.item}{o.routes_fully_checked ? '' : ' (not every route was checked)'}</li>)}</ul>
        )}
      </section>
      <section aria-label="Guesses" className="space-y-2">
        <h3 className="text-lg font-semibold">Guesses you gave ({d.guesses.length})</h3>
        {d.guesses.length === 0 ? <p className="text-sm text-muted-foreground">None. You can relate items with the related_to field in the API.</p> : (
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
                <Link to={nodeHref(s.id)} className="rounded-md border px-2 py-0.5 text-sm hover:bg-accent">{s.label}</Link>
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
      <div className="grid gap-4 lg:grid-cols-[1fr_18rem]">
        <GraphView key={`${k}-${full}`} nodes={graph.nodes} edges={graph.edges} layout="concentric" selectedId={sel} onSelect={setSel} label={`Graph of your list: ${graph.nodes.length} nodes and ${graph.edges.length} links. The links and connectors lists carry the same information.`} />
        {node ? <NodePanel node={node} /> : <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">Select a node to see its details. Thick outlines are your own items.</p>}
      </div>
      <KindLegend kinds={[...new Set(graph.nodes.map((n) => n.kind))]} />
    </div>
  )
}

function Results({ d, k, chosen, setChosen, onRerun, applied, before }: { d: DiscoverResponse; k: string; chosen: Pick[]; setChosen: (c: Pick[]) => void; onRerun: () => void; applied: string[]; before: DiscoverResponse['summary'] | null }) {
  const [tab, setTab] = useState<'links' | 'more' | 'routes' | 'graph'>('links')
  const delta = before ? summaryDelta(before, d.summary) : null
  const tabs = [['links', 'Links and connectors'], ['more', 'Clusters and gaps'], ['routes', `Routes (${d.routes.length})`], ['graph', 'Graph']] as const
  return (
    <div className="space-y-8">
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
      <Unclear d={d} chosen={chosen} setChosen={setChosen} onRerun={onRerun} applied={applied} />
      <section aria-label="Details" className="space-y-4">
        <TabList label="Result views" idPrefix="mt" value={tab} onChange={(t) => setTab(t as typeof tab)} tabs={tabs} />
        <div role="tabpanel" id={`mt-panel-${tab}`} aria-labelledby={`mt-tab-${tab}`}>
          {tab === 'links' && <Details d={d} />}
          {tab === 'more' && <More d={d} />}
          {tab === 'routes' && <RoutesTab d={d} />}
          {tab === 'graph' && <GraphTab d={d} k={k} />}
        </div>
      </section>
      <p className="text-xs text-muted-foreground">{d.meaning}</p>
    </div>
  )
}

export function MarketPage() {
  const [params] = useSearchParams()
  const [text, setText] = useState(params.get('example') ? EXAMPLE_ITEMS.join('\n') : (params.get('items') ?? ''))
  const [depth, setDepth] = useState(2)
  const [breadth, setBreadth] = useState(4)
  const scope = useScope()
  const [suites, setSuites] = useState<string[]>(scope)
  const [run, setRun] = useState<Run | null>(null)
  const [runId, setRunId] = useState(0)
  const [chosen, setChosen] = useState<Pick[]>([])
  const [before, setBefore] = useState<DiscoverResponse['summary'] | null>(null)
  const [fileError, setFileError] = useState<string | null>(null)
  const file = useRef<HTMLInputElement>(null)
  const items = parseItems(text)

  const req: DiscoverRequest | null = run ? { items: run.items.map((item) => ({ item })), picks: run.picks, depth: run.depth, breadth: run.breadth, suites: suitesParam(run.suites) } : null
  const key = `${runId}:${JSON.stringify(req)}`
  const res = useAsync((s) => (req ? api.discover(req, s) : Promise.resolve(null)), key)

  function start(e: FormEvent) {
    e.preventDefault()
    if (!items.length || items.length > MAX_ITEMS) return
    setBefore(null)
    setChosen([])
    setRunId((n) => n + 1)
    setRun({ items, depth, breadth, suites, picks: [] })
  }

  function rerun() {
    if (!run || !res.data) return
    setBefore(res.data.summary)
    setRunId((n) => n + 1)
    setRun({ ...run, picks: buildPicks(chosen) })
  }

  async function upload(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    setFileError(null)
    try {
      setText(parseItems(await f.text(), /\.csv$/i.test(f.name)).join('\n'))
    } catch {
      setFileError('Could not read that file. Use a .txt or .csv file.')
    }
  }

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-3xl font-semibold">Market list</h1>
        <p className="mt-2 max-w-2xl text-muted-foreground">Paste the roles, tasks and skills your market asks for. See how they connect, what they share, and what is missing from the taxonomies.</p>
      </header>

      <form onSubmit={start} className="space-y-4 rounded-lg border bg-card p-4">
        <div>
          <label htmlFor="market-items" className="text-sm font-medium">Your list, one item per line</label>
          <textarea
            id="market-items"
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={8}
            placeholder={'web developer\nSQL\ncloud technologies'}
            className="mt-1 w-full rounded-md border bg-background px-3 py-2 text-sm outline-offset-2 placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring"
            aria-describedby="market-count"
          />
          <p id="market-count" className={`mt-1 text-xs ${items.length > MAX_ITEMS ? 'text-destructive' : 'text-muted-foreground'}`}>
            {items.length} {items.length === 1 ? 'item' : 'items'}{items.length > MAX_ITEMS ? `. The most it can map is ${MAX_ITEMS}.` : ''}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => setText(EXAMPLE_ITEMS.join('\n'))}>Load example</Button>
          <Button type="button" variant="outline" size="sm" onClick={() => file.current?.click()}><Upload aria-hidden /> Upload .txt/.csv</Button>
          <input ref={file} type="file" accept=".txt,.csv,text/plain,text/csv" className="sr-only" tabIndex={-1} aria-label="Upload a .txt or .csv list" onChange={(e) => void upload(e)} />
        </div>
        {fileError && <p role="alert" className="text-sm text-destructive">{fileError}</p>}
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="mk-depth" className="text-sm font-medium">Depth (1 to 4)</label>
            <Input id="mk-depth" type="number" min={1} max={4} value={depth} onChange={(e) => setDepth(clamp(e.target.value, 2, 1, 4))} aria-describedby="mk-depth-h" />
            <p id="mk-depth-h" className="mt-1 text-xs text-muted-foreground">How many steps out from each item to look.</p>
          </div>
          <div>
            <label htmlFor="mk-breadth" className="text-sm font-medium">Breadth (1 to 10)</label>
            <Input id="mk-breadth" type="number" min={1} max={10} value={breadth} onChange={(e) => setBreadth(clamp(e.target.value, 4, 1, 10))} aria-describedby="mk-breadth-h" />
            <p id="mk-breadth-h" className="mt-1 text-xs text-muted-foreground">Wider finds more in between, and takes longer.</p>
          </div>
        </div>
        <ScopeControl value={suites} onChange={setSuites} />
        <Button type="submit" disabled={!items.length || items.length > MAX_ITEMS || (res.loading && !!run)}>Map my list</Button>
      </form>

      {res.loading && run && <Elapsed label="Mapping your list" hint="This takes 10 to 16 seconds" />}
      {res.error && (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-destructive">{res.error} <Button size="sm" variant="outline" onClick={res.retry}>Retry</Button></div>
      )}
      {res.data && run && (
        <Results d={res.data} k={key} chosen={chosen} setChosen={setChosen} onRerun={rerun} applied={run.picks} before={before} />
      )}
    </div>
  )
}
