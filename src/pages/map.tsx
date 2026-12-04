import { useMemo, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router'
import { Loader2 } from 'lucide-react'
import { api } from '@/api/client'
import type { MapRequest } from '@/api/types'
import { KindLegend } from '@/components/kind-legend'
import { GraphList } from '@/components/graph-list'
import { GraphView } from '@/components/graph-view'
import { NodePanel } from '@/components/node-panel'
import { ALL_SUITES, SuiteCheckboxes, suitesParam } from '@/components/suite-checkboxes'
import { SuiteStatus } from '@/components/suite-status'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { useAsync } from '@/hooks/use-async'
import { fromMap, mergeGraph, type Graph } from '@/lib/graph'

const BIG = 150
const EMPTY: Graph = { nodes: [], edges: [] }
const num = (v: string | null, d: number, lo: number, hi: number) => {
  const n = Number(v)
  return Number.isFinite(n) && v ? Math.min(hi, Math.max(lo, Math.round(n))) : d
}

interface Query { route: boolean; start: string; from: string; to: string; depth: number; breadth: number; suites: string[] }

function MapForm({ q, onRun }: { q: Query; onRun: (q: Query) => void }) {
  const [v, setV] = useState(q)
  const set = (p: Partial<Query>) => setV((x) => ({ ...x, ...p }))
  const ready = v.route ? v.from.trim() && v.to.trim() : v.start.trim()
  return (
    <form
      onSubmit={(e: FormEvent) => { e.preventDefault(); if (ready) onRun(v) }}
      className="space-y-4 rounded-lg border bg-card p-4"
    >
      <div className="flex items-center gap-2">
        <Switch id="route-mode" checked={v.route} onCheckedChange={(route) => set({ route })} />
        <label htmlFor="route-mode" className="text-sm font-medium">Route between two</label>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        {v.route ? (
          <>
            <div>
              <label htmlFor="route-from" className="text-sm font-medium">From</label>
              <Input id="route-from" value={v.from} onChange={(e) => set({ from: e.target.value })} placeholder="a job or skill, or a node id…" autoComplete="off" />
            </div>
            <div>
              <label htmlFor="route-to" className="text-sm font-medium">To</label>
              <Input id="route-to" value={v.to} onChange={(e) => set({ to: e.target.value })} placeholder="a job or skill, or a node id…" autoComplete="off" />
            </div>
          </>
        ) : (
          <div className="md:col-span-2">
            <label htmlFor="map-start" className="text-sm font-medium">Start</label>
            <Input id="map-start" value={v.start} onChange={(e) => set({ start: e.target.value })} placeholder="a job or skill, or a node id…" autoComplete="off" />
          </div>
        )}
        <div>
          <label htmlFor="map-depth" className="text-sm font-medium">Depth (1 to 4)</label>
          <Input id="map-depth" type="number" min={1} max={4} value={v.depth} onChange={(e) => set({ depth: num(e.target.value, 2, 1, 4) })} />
        </div>
        <div>
          <label htmlFor="map-breadth" className="text-sm font-medium">Breadth (1 to 10)</label>
          <Input id="map-breadth" type="number" min={1} max={10} value={v.breadth} onChange={(e) => set({ breadth: num(e.target.value, 4, 1, 10) })} />
        </div>
      </div>
      <SuiteCheckboxes value={v.suites} onChange={(suites) => set({ suites })} />
      <Button type="submit" disabled={!ready}>Show map</Button>
    </form>
  )
}

export function MapPage() {
  const [params, setParams] = useSearchParams()
  const q: Query = {
    route: params.has('route_from') || params.has('route_to'),
    start: params.get('start') ?? '',
    from: params.get('route_from') ?? '',
    to: params.get('route_to') ?? '',
    depth: num(params.get('depth'), 2, 1, 4),
    breadth: num(params.get('breadth'), 4, 1, 10),
    suites: params.get('suites')?.split(',').filter(Boolean) ?? ALL_SUITES,
  }
  const req: MapRequest | null = q.route
    ? q.from && q.to ? { route_from: q.from, route_to: q.to, depth: q.depth, breadth: q.breadth, suites: suitesParam(q.suites) } : null
    : q.start ? { start: q.start, depth: q.depth, breadth: q.breadth, suites: suitesParam(q.suites) } : null
  const reqKey = JSON.stringify(req)

  const map = useAsync((s) => (req ? api.map(req, s) : Promise.resolve(null)), reqKey)
  const [added, setAdded] = useState<{ key: string; graph: Graph }>({ key: '', graph: EMPTY })
  const [selected, setSelected] = useState<string | null>(null)
  const [expanding, setExpanding] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)

  const graph = useMemo(() => {
    const base = map.data ? fromMap(map.data) : EMPTY
    return added.key === reqKey ? mergeGraph(base, added.graph) : base
  }, [map.data, added, reqKey])
  const node = graph.nodes.find((n) => n.id === selected) ?? null

  const run = (n: Query) => {
    const next = new URLSearchParams()
    if (n.route) { next.set('route_from', n.from.trim()); next.set('route_to', n.to.trim()) } else next.set('start', n.start.trim())
    next.set('depth', String(n.depth)); next.set('breadth', String(n.breadth))
    if (suitesParam(n.suites)) next.set('suites', n.suites.join(','))
    setSelected(null)
    setParams(next)
  }

  async function expand(id: string, level: number) {
    setExpanding(id)
    setNote(null)
    try {
      const r = await api.map({ start: id, depth: 1, breadth: q.breadth, suites: suitesParam(q.suites) })
      const incoming = fromMap(r, { expansion: true, levelOffset: level })
      const merged = mergeGraph(graph, incoming)
      setAdded({ key: reqKey, graph: mergeGraph(added.key === reqKey ? added.graph : EMPTY, incoming) })
      const links = merged.edges.length - graph.edges.length
      setNote(merged.added || links ? `Added ${merged.added} nodes and ${links} links.` : 'Nothing new to add: those links are already on screen.')
    } catch (e) {
      setNote(e instanceof Error ? e.message : 'Could not expand this node.')
    } finally {
      setExpanding(null)
    }
  }

  // Route mode reads names, not node ids (a live API limit); start mode takes either.
  const pick = (_suite: string, c: { id: string; label: string }, side?: string | null) => {
    const next = new URLSearchParams(params)
    if (q.route) next.set(side === 'to' || side === 'target' ? 'route_to' : 'route_from', c.label)
    else next.set('start', c.id)
    setSelected(null)
    setParams(next)
  }

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-3xl font-semibold">Map</h1>
        <p className="mt-2 max-w-2xl text-muted-foreground">See what surrounds a skill or job in the taxonomies. Click a node to open it or expand its neighbourhood.</p>
      </header>

      <MapForm key={reqKey} q={q} onRun={run} />

      {map.loading && req && <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" aria-hidden /> Mapping{'…'}</p>}
      {map.error && (
        <div role="alert" className="flex items-center gap-3 text-sm text-destructive">
          {map.error} <Button size="sm" variant="outline" onClick={map.retry}>Retry</Button>
        </div>
      )}

      {map.data && (
        <>
          <p data-testid="graph-counts" className="text-sm text-muted-foreground">
            {graph.nodes.length} nodes, {graph.edges.length} links
            {q.route && map.data.nodes.some((n) => n.on_route) ? '. The route is highlighted and its stops are numbered.' : ''}
          </p>
          {graph.nodes.length > BIG && (
            <p role="note" className="rounded-md border border-beacon/60 bg-beacon/10 p-3 text-sm">
              This is a large map ({graph.nodes.length} nodes). Labels appear as you zoom in; lower the depth or breadth for a clearer view.
            </p>
          )}
          <div className="grid gap-4 lg:grid-cols-[1fr_18rem]">
            {graph.nodes.length > 0 ? (
              <GraphView
                key={reqKey}
                nodes={graph.nodes}
                edges={graph.edges}
                layout="concentric"
                selectedId={selected}
                onSelect={setSelected}
                label={`Graph of ${graph.nodes.length} nodes and ${graph.edges.length} links. A list view follows.`}
              />
            ) : (
              <p className="text-muted-foreground">Nothing to draw for this start.</p>
            )}
            <div className="space-y-3">
              {node ? (
                <NodePanel node={node}>
                  <Button size="sm" onClick={() => void expand(node.id, node.level)} disabled={expanding !== null}>
                    {expanding === node.id && <Loader2 className="animate-spin" aria-hidden />} Expand
                  </Button>
                </NodePanel>
              ) : (
                <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">Select a node to see its details.</p>
              )}
              {note && <p role="status" className="text-sm text-muted-foreground">{note}</p>}
              <p className="text-xs text-muted-foreground">
                Edges: solid is essential, dashed is optional. The thick outline marks the start. Colours show the kind of node.
              </p>
            </div>
          </div>
          <KindLegend kinds={[...new Set(graph.nodes.map((n) => n.kind))]} />
          <GraphList graph={graph} selectedId={selected} onSelect={setSelected} />
          <SuiteStatus suites={map.data.suites} onPick={pick} noDataText="no data for this question." />
          {map.data.warnings.length > 0 && <p className="text-xs text-muted-foreground">{map.data.warnings.join('; ')}</p>}
          <p className="text-xs text-muted-foreground">{map.data.meaning} <Link to="/search" className="underline">Search for a node</Link></p>
        </>
      )}
    </div>
  )
}
