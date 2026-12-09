// The pure half of the flows (path, routes, what comes next and before): columns by step, rows by
// label, curved connectors. Plain numbers out, so it is unit-tested and the view only draws.
import type { PathfindRoute, SuccessorEdge, SuccessorNode } from '@/api/types'

export interface FlowNode {
  id: string
  label: string
  /** An endpoint of the flow, drawn in ink. */
  end?: boolean
  /** No record behind it, so it cannot be opened. */
  plain?: boolean
}
export interface FlowColumn {
  title: string
  nodes: FlowNode[]
  /** Items the server counted but did not send. */
  unsent?: number
}
export interface FlowEdge {
  from: string
  to: string
  /** The taxonomy says so; otherwise it is a Talent Angels rule. */
  stated: boolean
}
export interface Flow {
  columns: FlowColumn[]
  edges: FlowEdge[]
}

/** Rows a cut column shows before "+N more". One row over is not cut: the note would take its place. */
export const LIMIT = 4
const ROW_GAP = 8
const HEAD = 24
const SMALL = 24
export const LINE = 19
export const PAD = 10
const CHAR = 7.7 // 15px serif, bold ends included

/**
 * Column width and gap for the room there is. When it is tight the gaps close up first; a column
 * never gets narrower than its longest word, and past that the flow scrolls.
 */
export function fitColumns(available: number, columns: readonly FlowColumn[]) {
  const n = columns.length
  const longest = Math.max(0, ...columns.flatMap((c) => c.nodes.flatMap((node) => node.label.split(/\s+/).map((w) => w.length))))
  const gap = available < n * 128 + (n - 1) * 32 ? 20 : 32
  const min = Math.max(112, Math.ceil(longest * CHAR) + 2 * PAD)
  return { width: Math.min(200, Math.max(min, Math.floor((available - (n - 1) * gap) / n))), gap }
}

/** Greedy word wrap for SVG text, which does not wrap itself. A longer word is cut. */
export function wrap(label: string, chars: number): string[] {
  const lines: string[] = []
  for (const word of label.split(/\s+/)) {
    const last = lines.at(-1)
    if (last !== undefined && last.length + 1 + word.length <= chars) {
      lines[lines.length - 1] = `${last} ${word}`
      continue
    }
    for (let i = 0; i < word.length; i += chars) lines.push(word.slice(i, i + chars))
  }
  return lines
}

export type Box = FlowNode & { x: number; y: number; w: number; h: number; lines: string[] }
export interface LaidColumn {
  title: string
  x: number
  /** Baseline of the heading. */
  y: number
  boxes: Box[]
  more?: { y: number; count: number; firstId: string }
  unsent?: { y: number; count: number }
}
export interface Wire {
  d: string
  stated: boolean
}

/**
 * Places the columns left to right, each centred on the tallest. A long column is
 * cut unless it is in `open`, or holds `reveal`; links to cut rows end at its "+N more".
 */
export function layoutFlow(columns: readonly FlowColumn[], edges: readonly FlowEdge[], { width, gap }: { width: number; gap: number }, open: ReadonlySet<number> = new Set(), reveal?: string | null) {
  const chars = Math.max(8, Math.floor((width - 2 * PAD) / CHAR))
  const sized = columns.map((c, i) => {
    const sorted = [...c.nodes].sort((a, b) => a.label.localeCompare(b.label))
    const all = open.has(i) || sorted.length === LIMIT + 1 || sorted.findIndex((n) => n.id === reveal) >= LIMIT
    const shown = all ? sorted : sorted.slice(0, LIMIT)
    const rows = shown.map((n) => {
      const lines = wrap(n.label, chars)
      return { ...n, lines, h: lines.length * LINE + 14 }
    })
    const cut = sorted.slice(shown.length)
    const height = HEAD + rows.reduce((sum, r) => sum + r.h + ROW_GAP, 0) + (cut.length ? SMALL : 0) + (c.unsent ? SMALL : 0)
    return { title: c.title, rows, cut, unsent: c.unsent ?? 0, height }
  })
  const height = Math.max(0, ...sized.map((c) => c.height))

  const at = new Map<string, { col: number; x: number; y: number; row: string }>()
  const laid: LaidColumn[] = sized.map((c, col) => {
    const x = col * (width + gap)
    const top = (height - c.height) / 2
    let y = top + HEAD
    const boxes = c.rows.map((r) => {
      const box = { ...r, x, y, w: width }
      at.set(r.id, { col, x, y: y + r.h / 2, row: r.id })
      y += r.h + ROW_GAP
      return box
    })
    const out: LaidColumn = { title: c.title, x, y: top + 14, boxes }
    if (c.cut.length) {
      out.more = { y, count: c.cut.length, firstId: c.cut[0].id }
      for (const n of c.cut) at.set(n.id, { col, x, y: y + SMALL / 2 - 2, row: `more:${col}` })
      y += SMALL
    }
    if (c.unsent) out.unsent = { y, count: c.unsent }
    return out
  })

  const wires = new Map<string, Wire>()
  for (const e of edges) {
    const a = at.get(e.from)
    const b = at.get(e.to)
    if (!a || !b || a === b || (a.row.startsWith('more:') && b.row.startsWith('more:'))) continue
    const key = `${a.row}>${b.row}`
    let d: string
    if (a.col === b.col) {
      d = `M${a.x} ${a.y}C${a.x - 22} ${a.y} ${a.x - 22} ${b.y} ${a.x} ${b.y}`
    } else {
      const [l, r] = a.col < b.col ? [a, b] : [b, a]
      const x1 = l.x + width
      const mid = (x1 + r.x) / 2
      d = `M${x1} ${l.y}C${mid} ${l.y} ${mid} ${r.y} ${r.x} ${r.y}`
    }
    wires.set(key, { d, stated: e.stated || !!wires.get(key)?.stated })
  }

  return { width: columns.length * (width + gap) - gap, height, columns: laid, wires: [...wires.values()] }
}

/** What comes next or before: a column per depth. Going back, the skill itself is on the right. */
export function walkFlow(nodes: readonly SuccessorNode[], edges: readonly SuccessorEdge[], before: boolean): Flow {
  const depths = [...new Set(nodes.map((n) => n.depth))].sort((a, b) => (before ? b - a : a - b))
  return {
    columns: depths.map((d) => ({
      title: d === 0 ? 'This skill' : `${d} ${d === 1 ? 'step' : 'steps'} ${before ? 'before' : 'after'}`,
      nodes: nodes.filter((n) => n.depth === d).map((n) => ({ id: n.id, label: n.label, end: d === 0 })),
    })),
    edges: edges.map((e) => ({ from: e.from_id, to: e.to_id, stated: e.kind === 'stated' })),
  }
}

/** The walk with only the links the taxonomy states: what is still reachable from the skill. */
export function statedOnly(nodes: readonly SuccessorNode[], edges: readonly SuccessorEdge[]): { nodes: SuccessorNode[]; edges: SuccessorEdge[] } {
  const stated = edges.filter((e) => e.kind === 'stated')
  const reached = new Set(nodes.filter((n) => n.depth === 0).map((n) => n.id))
  for (let grew = true; grew; ) {
    grew = false
    for (const e of stated) {
      for (const [a, b] of [[e.from_id, e.to_id], [e.to_id, e.from_id]]) {
        if (reached.has(a) && !reached.has(b)) {
          reached.add(b)
          grew = true
        }
      }
    }
  }
  return { nodes: nodes.filter((n) => reached.has(n.id)), edges: stated.filter((e) => reached.has(e.from_id) && reached.has(e.to_id)) }
}

export interface StepInput {
  title: string
  items: (FlowNode & { needs?: string[] })[]
  more: number
}

/** A learning order: from, a column per step, to. The order is our rule (dashed) except where an
 *  item names a prerequisite the taxonomy states. */
export function stepsFlow(from: FlowNode, to: FlowNode, steps: readonly StepInput[]): Flow {
  const columns: FlowColumn[] = [
    { title: 'You are', nodes: [{ ...from, end: true }] },
    ...steps.map((s) => ({ title: s.title, nodes: s.items, unsent: s.more })),
    { title: 'Goal', nodes: [{ ...to, end: true }] },
  ]
  const order = columns.slice(1).flatMap((c, i) => columns[i].nodes.flatMap((a) => c.nodes.map((b) => ({ from: a.id, to: b.id, stated: false }))))
  const stated = steps.flatMap((s) => s.items.flatMap((n) => (n.needs ?? []).map((pre) => ({ from: pre, to: n.id, stated: true }))))
  return { columns, edges: [...order, ...stated] }
}

/** Routes share their ends: one column per stop, the target always last. Every hop is a link the
 *  taxonomy states; which routes are listed is a policy, said beside the drawing. */
export function routesFlow(routes: readonly PathfindRoute[]): Flow {
  const length = Math.max(0, ...routes.map((r) => r.node_ids.length))
  const columns: FlowColumn[] = Array.from({ length }, (_, i) => ({ title: i === 0 ? 'You are' : i === length - 1 ? 'Goal' : `Stop ${i}`, nodes: [] }))
  const seen = new Set<string>()
  const edges: FlowEdge[] = []
  for (const r of routes) {
    r.node_ids.forEach((id, i) => {
      const last = i === r.node_ids.length - 1
      if (i > 0) edges.push({ from: r.node_ids[i - 1], to: id, stated: true })
      if (seen.has(id)) return
      seen.add(id)
      columns[last ? length - 1 : i].nodes.push({ id, label: r.labels[i], end: i === 0 || last })
    })
  }
  return { columns: columns.filter((c) => c.nodes.length > 0), edges }
}
