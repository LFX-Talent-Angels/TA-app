import { toGraphEdge } from '@/api/edges'
import type { DiscoverResponse, GraphEdge, MapResponse, SuccessorsResponse } from '@/api/types'

export interface GNode {
  id: string
  label: string
  kind: string
  suite: string
  /** Distance from the start (map level or successors depth). */
  level: number
  cite?: string
  isStart?: boolean
  onRoute?: boolean
  /** 1-based stop number on a route (the API counts stops from 0). */
  stop?: number
}

export interface GEdge extends GraphEdge {
  id: string
  onRoute?: boolean
  /** A map crosswalk link: the code source it comes from. */
  via?: string
}

export interface Graph {
  nodes: GNode[]
  edges: GEdge[]
}

export const edgeId = (e: GraphEdge) => `${e.source}>${e.target}>${e.label}`

/**
 * Adds `incoming` to `current`, skipping ids already present and
 * edges whose ends are not on screen. `added` is the number of new nodes.
 */
export function mergeGraph(current: Graph, incoming: Graph): Graph & { added: number } {
  const ids = new Set(current.nodes.map((n) => n.id))
  const nodes = [...current.nodes]
  let added = 0
  for (const n of incoming.nodes) {
    if (ids.has(n.id)) continue
    ids.add(n.id)
    nodes.push(n)
    added++
  }
  const seen = new Set<string>()
  const edges: GEdge[] = []
  for (const e of [...current.edges, ...incoming.edges]) {
    if (seen.has(e.id) || !ids.has(e.source) || !ids.has(e.target)) continue
    seen.add(e.id)
    edges.push(e)
  }
  return { nodes, edges, added }
}

interface MapOptions {
  /** An expansion: no start/route marks, levels counted from `levelOffset`. */
  expansion?: boolean
  levelOffset?: number
}

export function fromMap(m: MapResponse, opts: MapOptions = {}): Graph {
  const starts = new Set(Object.values(m.suites).flatMap((s) => (s.start ? [s.start.id] : [])))
  const stops = new Map(m.nodes.filter((n) => typeof n.stop === 'number').map((n) => [n.id, n.stop as number]))
  const nodes: GNode[] = m.nodes.map((n) => ({
    id: n.id, label: n.label, kind: n.kind, suite: n.suite, cite: n.cite,
    level: n.level + (opts.levelOffset ?? 0),
    ...(opts.expansion ? {} : { isStart: starts.has(n.id) && stops.size === 0, onRoute: !!n.on_route, stop: typeof n.stop === 'number' ? n.stop + 1 : undefined }),
  }))
  const edges: GEdge[] = m.edges.map((e) => {
    const g = toGraphEdge(e)
    const a = stops.get(g.source)
    const b = stops.get(g.target)
    return { ...g, id: edgeId(g), via: e.source ?? undefined, onRoute: !opts.expansion && a !== undefined && b !== undefined && Math.abs(a - b) === 1 }
  })
  const { nodes: n, edges: ed } = mergeGraph({ nodes: [], edges: [] }, { nodes, edges })
  return { nodes: n, edges: ed }
}

export function fromSuccessors(r: SuccessorsResponse): Graph {
  const nodes: GNode[] = []
  const edges: GEdge[] = []
  for (const [suite, s] of Object.entries(r.suites)) {
    for (const n of s.nodes ?? []) {
      nodes.push({ id: n.id, label: n.label, kind: n.kind, suite, cite: n.cite, level: n.depth, isStart: n.id === s.start?.id })
    }
    for (const e of s.edges ?? []) {
      const g = toGraphEdge(e)
      edges.push({ ...g, id: edgeId(g) })
    }
  }
  const { nodes: n, edges: ed } = mergeGraph({ nodes: [], edges: [] }, { nodes, edges })
  return { nodes: n, edges: ed }
}

export type KindCategory = 'occupation' | 'skill' | 'task' | 'software' | 'other'

/** Same grouping the graph styles use, so legends match the drawing. */
export function kindCategory(kind: string): KindCategory {
  if (kind === 'Occupation') return 'occupation'
  if (kind === 'Skill' || kind === 'SkillGroup') return 'skill'
  if (kind === 'Task') return 'task'
  if (kind === 'Software') return 'software'
  return 'other'
}

/**
 * A discover result as a graph. Unless `full`, only the resolved items and the connectors
 * between them are kept: the full result runs to 128-184 nodes.
 */
export function fromDiscover(d: DiscoverResponse, full: boolean): Graph {
  const itemIds = new Set(d.resolved.flatMap((r) => (r.status === 'resolved' && r.id ? [r.id] : [])))
  const connectorIds = new Set(d.connectors.map((c) => c.id))
  const nodes: GNode[] = d.nodes
    .filter((n) => full || itemIds.has(n.id) || connectorIds.has(n.id))
    .map((n) => ({ id: n.id, label: n.label, kind: n.kind, suite: n.suite, cite: n.cite, level: itemIds.has(n.id) ? 0 : connectorIds.has(n.id) ? 1 : 2, isStart: itemIds.has(n.id) }))
  const edges: GEdge[] = d.edges.map((e) => {
    const g = toGraphEdge(e)
    return { ...g, id: edgeId(g) }
  })
  const { nodes: n, edges: ed } = mergeGraph({ nodes: [], edges: [] }, { nodes, edges })
  return { nodes: n, edges: ed }
}
