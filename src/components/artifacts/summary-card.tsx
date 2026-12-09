import type { DiscoverResponse, MapResponse, PathfindResponse, RoadmapResponse, SuccessorsResponse } from '@/api/types'
import { useWorkspace } from '@/components/workspace'
import { artifacts, useArtifacts, type Artifact } from '@/lib/artifacts'
import { fromDiscover, fromMap, fromSuccessors, kindCategory, mergeGraph, type Graph } from '@/lib/graph'

function graphOf(a: Artifact): Graph | null {
  if (a.kind === 'map' && a.output) return a.expansions.reduce<Graph>((g, batch) => mergeGraph(g, batch as unknown as Graph), fromMap(a.output as unknown as MapResponse))
  if ((a.kind === 'successors' || a.kind === 'predecessors') && a.output) return fromSuccessors(a.output as unknown as SuccessorsResponse)
  if (a.kind === 'discover' && a.discover) return fromDiscover(a.discover.output as unknown as DiscoverResponse, false)
  return null
}

/** The live "N nodes, M links"-style line under an artifact's title: cheap to compute from what
 *  is already on the artifact, no API call. */
function countsText(a: Artifact, graph: Graph | null): string {
  if (a.kind === 'map') {
    if (!graph) return 'No data yet.'
    return `${graph.nodes.length} nodes, ${graph.edges.length} links${a.expansions.length ? ', including expansions' : ''}`
  }
  if (a.kind === 'successors' || a.kind === 'predecessors') {
    if (!graph) return 'No data yet.'
    return `${graph.nodes.length} skill${graph.nodes.length === 1 ? '' : 's'}`
  }
  if (a.kind === 'path') {
    if (a.pathfind) {
      const p = a.pathfind as unknown as PathfindResponse
      const suites = Object.values(p.suites)
      const gap = suites.reduce((n, s) => n + (s.gap ? s.gap.essential.length + s.gap.optional.length : 0), 0)
      const routes = suites.reduce((n, s) => n + (s.routes?.length ?? 0), 0)
      return `Gap of ${gap} skills, ${routes} route${routes === 1 ? '' : 's'}`
    }
    if (a.roadmap) {
      const r = a.roadmap as unknown as RoadmapResponse
      return `${r.steps.length} step${r.steps.length === 1 ? '' : 's'}`
    }
    return 'Pick a starting job and a target job.'
  }
  if (a.kind === 'discover') {
    if (!a.discover) return 'No data yet.'
    const d = a.discover.output as unknown as DiscoverResponse
    const base = `${d.summary.links} links, ${d.summary.connectors} connectors`
    const before = a.discover.before as unknown as DiscoverResponse['summary'] | undefined
    return before ? `${base} (links ${before.links} before)` : base
  }
  if (a.kind === 'tag') return `${(a.context as { rows?: number }).rows ?? 0} rows`
  return 'Node card'
}

const isWalk = (a: Artifact) => a.kind === 'successors' || a.kind === 'predecessors'

const FILL = { occupation: 'fill-kind-occupation', skill: 'fill-kind-skill', task: 'fill-kind-task', software: 'fill-kind-software', other: 'fill-kind-group' }

/** A 48 px drawing of the artifact itself: rings by level for a graph, columns for a flow. */
function Thumb({ a, graph }: { a: Artifact; graph: Graph | null }) {
  const pos = new Map<string, { x: number; y: number; fill: string }>()
  let links: [string, string][] = []
  if (graph && isWalk(a)) {
    // Columns by depth; going back, the skill itself is on the right.
    const depth = Math.max(1, ...graph.nodes.map((n) => n.level))
    for (let level = 0; level <= depth; level++) {
      const column = graph.nodes.filter((n) => n.level === level)
      const step = Math.min(9, 40 / Math.max(1, column.length))
      const x = 7 + ((a.kind === 'predecessors' ? depth - level : level) * 34) / depth
      column.forEach((n, k) => pos.set(n.id, { x, y: 24 + (k - (column.length - 1) / 2) * step, fill: level === 0 ? 'fill-foreground' : FILL[kindCategory(n.kind)] }))
    }
    links = graph.edges.map((e) => [e.source, e.target])
  } else if (graph) {
    const rings = new Map<number, Graph['nodes']>()
    for (const n of graph.nodes) rings.set(n.level, [...(rings.get(n.level) ?? []), n])
    const levels = [...rings.keys()].sort((x, y) => x - y)
    levels.forEach((level, i) => {
      const ring = rings.get(level)!
      const r = levels.length === 1 ? 17 : ring.length === 1 && i === 0 ? 0 : (20 * (i + 0.4)) / (levels.length - 0.6)
      ring.forEach((n, k) => {
        const t = (k / ring.length) * Math.PI * 2 + i * 0.6
        pos.set(n.id, { x: 24 + r * Math.cos(t), y: 24 + r * Math.sin(t) * 0.8, fill: FILL[kindCategory(n.kind)] })
      })
    })
    links = graph.edges.map((e) => [e.source, e.target])
  } else if (a.kind === 'path') {
    const steps = (a.roadmap as unknown as RoadmapResponse | null)?.steps ?? []
    const sizes = [1, ...(steps.length ? steps.slice(0, 3).map((s) => Math.min(3, Math.max(1, s.items.length))) : [3, 2]), 1]
    sizes.forEach((count, c) => {
      for (let k = 0; k < count; k++) {
        const end = c === 0 || c === sizes.length - 1
        pos.set(`${c}:${k}`, { x: 6 + (c * 36) / (sizes.length - 1), y: 24 + (k - (count - 1) / 2) * 10, fill: end ? 'fill-foreground' : 'fill-kind-skill' })
      }
    })
    links = [...pos.keys()].flatMap((from) => [...pos.keys()].filter((to) => Number(to.split(':')[0]) === Number(from.split(':')[0]) + 1).map((to): [string, string] => [from, to]))
  } else if (a.kind === 'tag') {
    // A table: one mark per row.
    for (let k = 0; k < 4; k++) pos.set(`row:${k}`, { x: 10, y: 12 + k * 8, fill: k === 2 ? 'fill-v-review' : 'fill-v-accepted' })
    for (let k = 0; k < 4; k++) pos.set(`end:${k}`, { x: 38, y: 12 + k * 8, fill: 'fill-muted-foreground' })
    links = [0, 1, 2, 3].map((k): [string, string] => [`row:${k}`, `end:${k}`])
  } else {
    pos.set('node', { x: 24, y: 24, fill: 'fill-foreground' })
  }
  return (
    <svg viewBox="0 0 48 48" className="size-12 shrink-0 rounded-md border bg-card" aria-hidden>
      <g className="stroke-muted-foreground" strokeWidth="0.5" opacity="0.45">
        {links.map(([s, t], i) => {
          const from = pos.get(s)
          const to = pos.get(t)
          return from && to ? <line key={i} x1={from.x} y1={from.y} x2={to.x} y2={to.y} /> : null
        })}
      </g>
      {[...pos].map(([id, p]) => <circle key={id} cx={p.x} cy={p.y} r={pos.size > 30 ? 1.2 : 2} className={p.fill} />)}
    </svg>
  )
}

/**
 * The one line a turn shows for an artifact already in the store: a thumbnail, the title, a live
 * count line, and a click that brings it open and focused in the canvas.
 */
export function SummaryCard({ id }: { id: string }) {
  const { openCanvas } = useWorkspace()
  const { all } = useArtifacts()
  const a = all.find((x) => x.id === id)
  if (!a) return null
  const graph = graphOf(a)
  return (
    <button
      type="button"
      data-testid="artifact-card"
      data-kind={a.kind}
      data-artifact-id={a.id}
      aria-label={`Open ${a.title} in the canvas`}
      onClick={() => {
        artifacts.activate(a.id)
        openCanvas({ focus: true })
      }}
      className="-ml-1.5 flex w-full max-w-md items-center gap-2.5 rounded-lg p-1.5 text-left text-sm hover:bg-muted"
    >
      <Thumb a={a} graph={graph} />
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 font-semibold">{a.title}</span>
        <span className="block truncate text-[13px] text-muted-foreground">{countsText(a, graph)}</span>
      </span>
    </button>
  )
}
