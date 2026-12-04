import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import type { DiscoverResponse, MapResponse, RoadmapResponse, SuccessorsResponse } from '@/api/types'
import { GraphView } from '@/components/graph-view'
import { KindLegend } from '@/components/kind-legend'
import { NodePanel } from '@/components/node-panel'
import { Badge } from '@/components/ui/badge'
import { fromMap, fromSuccessors, type Graph } from '@/lib/graph'
import { nodeHref, suiteLabel } from '@/lib/suites'

const open = 'text-sm font-medium underline underline-offset-2'

function Graphic({ graph, layout, label, children }: { graph: Graph; layout: 'concentric' | 'breadthfirst'; label: string; children: React.ReactNode }) {
  const [sel, setSel] = useState<string | null>(null)
  const node = graph.nodes.find((n) => n.id === sel) ?? null
  if (graph.nodes.length === 0) return <p className="text-sm text-muted-foreground">Nothing to draw for this one.</p>
  return (
    <div className="space-y-2">
      <GraphView compact nodes={graph.nodes} edges={graph.edges} layout={layout} selectedId={sel} onSelect={setSel} label={`${label}: ${graph.nodes.length} nodes and ${graph.edges.length} links.`} />
      <KindLegend kinds={[...new Set(graph.nodes.map((n) => n.kind))]} />
      {node && <NodePanel node={node} />}
      <p className="flex flex-wrap items-center gap-x-4 text-xs text-muted-foreground">
        {graph.nodes.length} nodes, {graph.edges.length} links {children}
      </p>
    </div>
  )
}

function MapOut({ d }: { d: MapResponse }) {
  const graph = useMemo(() => fromMap(d), [d])
  const route = d.nodes.some((n) => n.on_route)
  return (
    <Graphic graph={graph} layout="concentric" label="Map">
      {!route && <Link to={`/map?start=${encodeURIComponent(d.query)}`} className={open}>Open in Map</Link>}
    </Graphic>
  )
}

function SuccessorsOut({ d }: { d: SuccessorsResponse }) {
  const graph = useMemo(() => fromSuccessors(d), [d])
  return (
    <Graphic graph={graph} layout="breadthfirst" label="What comes next">
      <Link to={`/next?skill=${encodeURIComponent(d.x)}`} className={open}>Open in What comes next</Link>
    </Graphic>
  )
}

function RoadmapOut({ d }: { d: RoadmapResponse }) {
  return (
    <div className="space-y-2">
      <ol className="space-y-2">
        {d.steps.map((s) => (
          <li key={s.step} className="rounded-lg border bg-card p-3">
            <h3 className="text-sm font-semibold">Step {s.step}{s.name ? `: ${s.name}` : ''}</h3>
            <ul className="mt-1 space-y-0.5 text-sm">
              {s.items.map((i) => (
                <li key={`${i.suite}-${i.id}`}>
                  <Link to={nodeHref(i.id)} className="hover:underline">{i.label}</Link> <span className="text-xs text-muted-foreground">{suiteLabel(i.suite)}</span>
                  {i.stated_prerequisite && <Badge variant="secondary" className="ml-2">Stated prerequisite</Badge>}
                </li>
              ))}
            </ul>
            {s.more > 0 && <p className="mt-1 text-xs text-muted-foreground">+{s.more} more not shown</p>}
          </li>
        ))}
      </ol>
      <Link to={`/path?from=${encodeURIComponent(String(d.from))}&to=${encodeURIComponent(String(d.to))}`} className={open}>Open in Path</Link>
    </div>
  )
}

function DiscoverOut({ d }: { d: DiscoverResponse }) {
  const s = d.summary
  const cells: [string, number][] = [['Items resolved', s.resolved_items], ['Links', s.links], ['Connectors', s.connectors], ['Clusters', s.clusters], ['Not in any taxonomy', s.not_in_any_taxonomy]]
  const items = d.items.map((i) => i.item).join('\n')
  return (
    <div className="space-y-2">
      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border bg-border sm:grid-cols-5">
        {cells.map(([k, v]) => <div key={k} className="bg-card p-2"><dd className="font-heading text-xl font-semibold tabular-nums">{v}</dd><dt className="text-xs text-muted-foreground">{k}</dt></div>)}
      </dl>
      <ol className="space-y-1 text-sm">
        {d.connectors.slice(0, 5).map((c) => (
          <li key={c.id}><Link to={nodeHref(c.id)} className="font-medium hover:underline">{c.label}</Link> <span className="text-xs text-muted-foreground">{suiteLabel(c.suite)} {'·'} {c.item_count} items</span></li>
        ))}
      </ol>
      <Link to={`/market?items=${encodeURIComponent(items)}`} className={open}>Open in Market list</Link>
    </div>
  )
}

/** The structured result of a capability or slash command, drawn with the app's own views. */
export function ChatOutput({ capability, output, files }: { capability: string | null; output: Record<string, unknown>; files: string[] }) {
  return (
    <div className="space-y-2" data-testid="chat-output">
      {capability === 'map' && <MapOut d={output as unknown as MapResponse} />}
      {capability === 'successors' && <SuccessorsOut d={output as unknown as SuccessorsResponse} />}
      {capability === 'roadmap' && <RoadmapOut d={output as unknown as RoadmapResponse} />}
      {capability === 'discover' && <DiscoverOut d={output as unknown as DiscoverResponse} />}
      {files.length > 0 && <p className="text-xs text-muted-foreground">Full result, on the server: {files.join(', ')}</p>}
    </div>
  )
}
