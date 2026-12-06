import { RULE, statedBy } from './reasons'
// The pure half of the 3D graph: rings, sizes, pinning, connections and label choice.
// No three.js here, so it is unit-tested directly and stays out of the lazy chunk.
import type { GEdge, GNode, Graph } from './graph'

export type StageMode = 'map' | 'market'

/** A node as the force engine sees it: it writes x/y/z, and f* pins them. */
export interface SimNode extends GNode {
  ring: number
  x?: number
  y?: number
  z?: number
  fx?: number
  fy?: number
  fz?: number
}

/**
 * A map: each ring is one step from the start. A market list: your own items (`isStart`) sit on
 * the outer ring and what connects them is inside.
 */
export function ringsOf(nodes: readonly GNode[], mode: StageMode): Map<string, number> {
  if (mode === 'map') return new Map(nodes.map((n) => [n.id, n.level]))
  const outer = Math.max(1, ...nodes.filter((n) => !n.isStart).map((n) => n.level)) + 1
  return new Map(nodes.map((n) => [n.id, n.isStart ? outer : Math.max(1, n.level)]))
}

export const RING = 70
/** Several starts (one per taxonomy) cannot all sit on one point, so ring 0 gets a small circle. */
export const ringRadius = (ring: number, centreCount = 1) => (ring > 0 ? RING * ring : centreCount > 1 ? RING / 3 : 0)

export function degrees(edges: readonly GEdge[]): Map<string, number> {
  const d = new Map<string, number>()
  for (const e of edges) for (const id of [e.source, e.target]) d.set(id, (d.get(id) ?? 0) + 1)
  return d
}

/** Size shows how connected a node is. */
export const nodeRadius = (degree: number) => Math.min(10, 2.4 + 1.3 * Math.sqrt(degree))

/**
 * Pins every node already on screen where it is, and puts the new ones within 10 units of the
 * node they hang from, so an Expand grows out of it and nothing else moves. Mutates `prev` in
 * place: the force engine tracks nodes by object identity.
 */
export function mergeExpansion<T extends SimNode>(prev: T[], next: T[], anchorId: string): T[] {
  for (const n of prev) {
    n.fx = n.x ?? 0
    n.fy = n.y ?? 0
    n.fz = n.z ?? 0
  }
  const ids = new Set(prev.map((n) => n.id))
  const at = prev.find((n) => n.id === anchorId)
  const fresh = next.filter((n) => !ids.has(n.id))
  fresh.forEach((n, i) => {
    const angle = i * 2.4 // golden angle: no two new nodes start on the same spot
    n.x = (at?.x ?? 0) + 8 * Math.cos(angle)
    n.y = (at?.y ?? 0) + ((i % 3) - 1) * 3
    n.z = (at?.z ?? 0) + 8 * Math.sin(angle)
  })
  return [...prev, ...fresh]
}

/** The on-screen node most of the new ones hang from. */
export function anchorFor(onScreen: ReadonlySet<string>, edges: readonly GEdge[]): string {
  const hits = new Map<string, number>()
  for (const e of edges) {
    const a = onScreen.has(e.source)
    if (a === onScreen.has(e.target)) continue
    const id = a ? e.source : e.target
    hits.set(id, (hits.get(id) ?? 0) + 1)
  }
  return [...hits].sort((x, y) => y[1] - x[1])[0]?.[0] ?? ''
}

export const neighbourhood = (edges: readonly GEdge[], id: string): Set<string> =>
  new Set([id, ...edges.flatMap((e) => (e.source === id ? [e.target] : e.target === id ? [e.source] : []))])

/** List and `[` `]` order: ring by ring, then by label. */
export const orderNodes = (nodes: readonly GNode[], rings: ReadonlyMap<string, number>): GNode[] =>
  [...nodes].sort((a, b) => (rings.get(a.id) ?? 0) - (rings.get(b.id) ?? 0) || a.label.localeCompare(b.label))

export function ringName(ring: number, mode: StageMode, outer: number): string {
  if (mode === 'market') return ring === outer ? 'Your items' : ring === 1 ? 'Connectors' : 'Everything else'
  return ring === 0 ? 'Start' : `${ring} ${ring === 1 ? 'step' : 'steps'} out`
}

/** "SkillGroup" as words ("Skill group"), and "ISCOGroup" as "ISCO group". */
export const kindName = (kind: string) => kind.replace(/(?<=[a-z]|[A-Z]{2})[A-Z](?=[a-z])/g, (c) => ` ${c.toLowerCase()}`)

export const linkCount = (n: number) => `${n} ${n === 1 ? 'link' : 'links'}`

function relationName(e: GEdge, out: boolean, suite?: string): string {
  const name =
    e.label === 'needed_by' ? (out ? 'Needed by' : 'Needs')
    : e.label === 'parent' ? (out ? 'Broader' : 'Narrower')
    : e.label === 'related' ? 'Related'
    : e.label === 'stated' || e.label === 'policy' ? (out ? 'Leads to' : 'Comes from')
    : `${e.label.replaceAll('_', ' ').replace(/^./, (c) => c.toUpperCase())}${out ? '' : ' (incoming)'}`
  if (e.label === 'policy') return `${name}, ${RULE}`
  if (e.label === 'stated') return `${name}, ${statedBy(suite)}`
  return e.strength ? `${name}, ${e.strength}` : name
}

/** A node's links as the details panel lists them: grouped by relation, direction and strength. */
export function connections(graph: Graph, id: string): { heading: string; nodes: GNode[] }[] {
  const byId = new Map(graph.nodes.map((n) => [n.id, n]))
  const groups = new Map<string, GNode[]>()
  for (const e of graph.edges) {
    if (e.source !== id && e.target !== id) continue
    const out = e.source === id
    const other = byId.get(out ? e.target : e.source)
    if (!other) continue
    const heading = relationName(e, out, byId.get(id)?.suite)
    const same = groups.get(heading) ?? []
    // Two links to one neighbour under one heading list it once.
    if (!same.some((n) => n.id === other.id)) groups.set(heading, [...same, other])
  }
  // Essential links first, then by size.
  return [...groups]
    .map(([heading, nodes]) => ({ heading, nodes: nodes.sort((a, b) => a.label.localeCompare(b.label)) }))
    .sort((a, b) => Number(b.heading.endsWith('essential')) - Number(a.heading.endsWith('essential')) || b.nodes.length - a.nodes.length)
}

export interface LabelBox {
  id: string
  /** Screen position of the node, and the label's estimated width. */
  x: number
  y: number
  w: number
  priority: number
  /** Selected or hovered: shown even if it covers another. */
  force?: boolean
}

export const MAX_LABELS = 14

/** At most `max` labels, most important first, none covering another. */
export function pickLabels(boxes: readonly LabelBox[], max = MAX_LABELS): Set<string> {
  const taken: LabelBox[] = []
  for (const b of [...boxes].sort((a, c) => Number(!!c.force) - Number(!!a.force) || c.priority - a.priority)) {
    if (taken.length >= max) break
    if (!b.force && taken.some((t) => b.x < t.x + t.w && t.x < b.x + b.w && Math.abs(b.y - t.y) < 16)) continue
    taken.push(b)
  }
  return new Set(taken.map((t) => t.id))
}
