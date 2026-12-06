// Everything a view can be saved as, made in the browser from data the app already has. The
// builders at the top are pure (unit-tested); the drawing and download helpers need a DOM.
import { getSettings } from '@/api/settings'
import type { DiscoverResponse, PathfindResponse, PathfindSuite, RoadmapResponse, SuccessorsResponse, AgentResult } from '@/api/types'
import type { Graph3DHandle } from '@/components/graph-3d'
import { cssColor, toRgb } from './css-color'
import type { Graph } from './graph'
import { explainReasons, orderNote, RULE, statedBy } from './reasons'
import { statusLabel, suiteLabel } from './suites'

// --- names and CSV -----------------------------------------------------------------------------

export function slug(title: string): string {
  const s = title.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-')
  return s.replace(/^-+/, '').slice(0, 80).replace(/-+$/, '') || 'export'
}

export const fileName = (title: string, ext: string) => `${slug(title)}.${ext}`

/** A spreadsheet runs a cell that starts like a formula, so those get a leading quote. */
function cell(v: unknown): string {
  let s = v === null || v === undefined ? '' : String(v)
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`
  return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s
}

/** BOM and CRLF so Excel opens accents and rows correctly. */
export const toCsv = (rows: readonly (readonly unknown[])[]): string => `﻿${rows.map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`

export const toJson = (v: unknown) => `${JSON.stringify(v, null, 2)}\n`

// --- Markdown ----------------------------------------------------------------------------------

/** Labels come from taxonomies and the user: keep them from turning into Markdown. */
const md = (s: string) => s.replace(/[\\`*_[\]<>]/g, '\\$&').replace(/\s+/g, ' ')
const isUrl = (s: string) => /^https?:\/\/\S+$/.test(s)
const mdLink = (label: string, url?: string | null) => (url && isUrl(url) ? `[${md(label)}](${url.replaceAll('(', '%28').replaceAll(')', '%29')})` : md(label))

/** A chat reply: where it came from, the text as written, and its records as links. */
export function answerMarkdown(origin: string | null, text: string, results: readonly AgentResult[]): string {
  const cited = results.flatMap((r) => r.nodes).map((n) => {
    const id = isUrl(n.source_id) ? '' : `, id ${md(n.source_id)}`
    return `- ${mdLink(n.pref_label, n.source_id)} (${n.kind} in ${suiteLabel(n.suite)}${id})`
  })
  return [origin && `_${origin}_`, text.trim(), cited.length && `Sources:\n\n${cited.join('\n')}`].filter(Boolean).join('\n\n') + '\n'
}

// --- map and market list -----------------------------------------------------------------------

export function mapCsv(g: Graph): string {
  const node = new Map(g.nodes.map((n) => [n.id, n]))
  return toCsv([
    ['from', 'from_id', 'relation', 'strength', 'to', 'to_id', 'source'],
    ...g.edges.map((e) => [node.get(e.source)?.label, e.source, e.label, e.strength, node.get(e.target)?.label, e.target, e.via ?? suiteLabel(node.get(e.source)?.suite ?? '')]),
  ])
}

/** One sheet: your items, the links between them and the connectors, told apart by `section`. */
export function marketCsv(d: DiscoverResponse): string {
  const list = (a: string[]) => a.join('; ')
  return toCsv([
    ['section', 'name', 'id', 'relation', 'strength', 'to', 'to_id', 'taxonomy', 'kind', 'status', 'items', 'item_count', 'note'],
    ...d.items.map((i) => ['item', i.item, '', '', '', '', '', list(i.resolved_in.map(suiteLabel)), i.kind, i.not_in_any_taxonomy ? 'not in any taxonomy' : i.status, '', '', i.unclear_in.length ? `unclear in ${list(i.unclear_in.map(suiteLabel))}` : '']),
    ...d.links.map((l) => ['link', l.a, l.a_id, l.relation, l.strength, l.b, l.b_id, l.suite && suiteLabel(l.suite), '', '', '', '', '']),
    ...d.connectors.map((c) => ['connector', c.label, c.id, '', '', '', '', suiteLabel(c.suite), c.kind, '', list(c.items.map((i) => i.item)), c.item_count, list([...(c.broad ? ['broad'] : []), ...(c.tool_only ? ['tool only'] : [])])]),
  ])
}

// --- path --------------------------------------------------------------------------------------

export interface PathStep {
  step: number
  title: string
  items: { id: string; label: string; stated: boolean; note: string }[]
  /** Counted by the server but not sent. */
  more: number
}

export const stepTitle = (step: number, name?: string) => `Step ${step}${name && !/^step\s*\d+$/i.test(name) ? `: ${name}` : ''}`

/** One taxonomy's learning order: from the roadmap when it has one, else from pathfind. */
export function pathSteps(rm: RoadmapResponse | null | undefined, p: PathfindSuite | undefined, suite: string): PathStep[] {
  if (rm?.suites[suite]) {
    return rm.steps.flatMap((s) => {
      const items = s.items.filter((i) => i.suite === suite)
      if (!items.length) return []
      return [{ step: s.step, title: stepTitle(s.step, s.name), more: s.more, items: items.map((i) => ({ id: i.id, label: i.label, stated: i.stated_prerequisite, note: explainReasons(i.reasons.filter((r) => !r.startsWith(`${suite}:needs:`))) })) }]
    })
  }
  // A pathfind order names skills only; the gap has their ids.
  const gap = p?.gap ? [...p.gap.essential, ...p.gap.optional, ...p.gap.software] : []
  const ids = new Map(gap.map((g) => [g.label, g.id]))
  return (p?.learning_order ?? []).map((s) => ({ step: s.step, title: stepTitle(s.step), more: s.more, items: s.items.map((i) => ({ id: ids.get(i.label) ?? '', label: i.label, stated: i.stated, note: '' })) }))
}

const GAP = [['essential', 'Essential'], ['optional', 'Optional'], ['software', 'Software']] as const

/** Every taxonomy the path has something for, with what the three views show. */
function pathSuites(pf: PathfindResponse | null, rm: RoadmapResponse | null) {
  const names = [...new Set([...Object.keys(pf?.suites ?? {}), ...Object.keys(rm?.suites ?? {})])]
  return names.flatMap((suite) => {
    const p = pf?.suites[suite]
    const status = p?.status ?? rm?.suites[suite]?.status ?? 'ok'
    if (status === 'not_searched') return []
    const from = p?.start ?? rm?.suites[suite]?.start
    const to = p?.target ?? rm?.suites[suite]?.target
    return [{ suite, status, from: from?.label ?? '', to: to?.label ?? '', steps: pathSteps(rm, p, suite), gap: p?.gap ?? null, routes: p?.routes ?? [] }]
  })
}

export function pathMarkdown(title: string, pf: PathfindResponse | null, rm: RoadmapResponse | null): string {
  const out = [`# ${md(title)}`]
  for (const s of pathSuites(pf, rm)) {
    out.push(`## ${suiteLabel(s.suite)}${s.from && s.to ? `: ${md(s.from)} to ${md(s.to)}` : ''}`)
    if (!s.steps.length && !s.gap && !s.routes.length) {
      out.push(statusLabel(s.status === 'ok' ? (rm?.suites[s.suite]?.status ?? s.status) : s.status))
      continue
    }
    if (s.steps.length) {
      out.push('### Learning order')
      for (const step of s.steps) {
        const lines = step.items.map((i) => `- [ ] ${md(i.label)}${i.stated ? ` (${statedBy(s.suite)})` : ''}`)
        if (step.more > 0) lines.push(`- +${step.more} more not listed`)
        out.push(`#### ${md(step.title)}`, lines.join('\n'))
      }
      out.push(orderNote(rm?.policy))
    }
    if (s.gap) {
      out.push('### Skill gap')
      for (const [key, name] of GAP) out.push(`#### ${name} (${s.gap[key].length})`, s.gap[key].map((g) => `- [ ] ${md(g.label)}`).join('\n') || 'None.')
    }
    if (s.routes.length) {
      out.push('### Routes', 'Each link is stated by the taxonomy. Which routes are listed, and their order, is a Talent Angels rule (route-rank-v1).')
      out.push(s.routes.map((r, i) => `${i + 1}. ${r.labels.map(md).join(' → ')}${typeof r.score === 'number' ? ` (score ${r.score.toFixed(2)})` : ''}`).join('\n'))
    }
  }
  return `${out.join('\n\n')}\n`
}

export function pathCsv(pf: PathfindResponse | null, rm: RoadmapResponse | null): string {
  const rows: unknown[][] = [['section', 'taxonomy', 'step', 'skill', 'id', 'link_source', 'note']]
  for (const s of pathSuites(pf, rm)) {
    const name = suiteLabel(s.suite)
    for (const step of s.steps) {
      for (const i of step.items) rows.push(['learning order', name, step.step, i.label, i.id, i.stated ? statedBy(s.suite) : RULE, i.note])
      if (step.more > 0) rows.push(['learning order', name, step.step, '', '', '', `${step.more} more not listed`])
    }
    if (s.gap) for (const [key] of GAP) for (const g of s.gap[key]) rows.push(['gap', name, '', g.label, g.id, statedBy(s.suite), key])
    s.routes.forEach((r, n) => r.labels.forEach((label, i) => rows.push(['route', name, i, label, r.node_ids[i], statedBy(s.suite), `route ${n + 1}${typeof r.score === 'number' ? `, score ${r.score.toFixed(2)}` : ''}`])))
  }
  return toCsv(rows)
}

// --- what comes next / before ------------------------------------------------------------------

function walkLinks(res: SuccessorsResponse) {
  return Object.entries(res.suites).flatMap(([suite, s]) => {
    const node = new Map((s.nodes ?? []).map((n) => [n.id, n]))
    return (s.edges ?? []).map((e) => ({ suite, e, from: node.get(e.from_id), to: node.get(e.to_id) }))
  })
}

export const walkCsv = (res: SuccessorsResponse): string =>
  toCsv([
    ['taxonomy', 'from', 'from_id', 'to', 'to_id', 'link_source', 'reason', 'source'],
    ...walkLinks(res).map(({ suite, e, from, to }) => [suiteLabel(suite), from?.label, e.from_id, to?.label, e.to_id, e.kind === 'stated' ? statedBy(suite) : RULE, explainReasons(e.reason ? [e.reason] : []), (res.direction === 'before' ? from : to)?.cite]),
  ])

export function walkMarkdown(title: string, res: SuccessorsResponse): string {
  const before = res.direction === 'before'
  const out = [`# ${md(title)}`]
  for (const [suite, s] of Object.entries(res.suites)) {
    if (s.status === 'not_searched') continue
    out.push(`## ${suiteLabel(suite)}`)
    const nodes = s.nodes ?? []
    const depths = [...new Set(nodes.map((n) => n.depth))].filter((d) => d > 0).sort((a, b) => (before ? b - a : a - b))
    if (!depths.length) {
      out.push(s.status === 'ok' ? `Nothing ${before ? 'before' : 'after'} this skill.` : statusLabel(s.status))
      continue
    }
    for (const d of depths) {
      const lines = nodes.filter((n) => n.depth === d).map((n) => {
        // The links that put this skill here: towards the start when looking back, from it otherwise.
        const links = (s.edges ?? [])
          .filter((e) => (before ? e.from_id : e.to_id) === n.id)
          .map((e) => `${md(nodes.find((x) => x.id === (before ? e.to_id : e.from_id))?.label ?? '')} (${e.kind === 'stated' ? statedBy(suite) : RULE})`)
        return `- [ ] ${mdLink(n.label, n.cite)}${links.length ? `: comes ${before ? 'before' : 'after'} ${links.join(', ')}` : ''}`
      })
      out.push(`### ${d} ${d === 1 ? 'step' : 'steps'} ${before ? 'before' : 'after'}`, lines.join('\n'))
    }
  }
  out.push(orderNote(res.policy))
  return `${out.join('\n\n')}\n`
}

// --- in the browser ----------------------------------------------------------------------------

export function download(data: Blob | string, name: string, type = 'text/plain') {
  const url = URL.createObjectURL(typeof data === 'string' ? new Blob([data], { type: `${type};charset=utf-8` }) : data)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000) // some browsers read it after the click returns
}

export interface Caption {
  title: string
  /** Taxonomy labels, date, and "Sample data" when mocked. */
  meta: string
}

export function caption(title: string, suites: readonly string[], mock: boolean, now = new Date()): Caption {
  const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  return { title, meta: [[...new Set(suites)].map(suiteLabel).join(', '), date, mock ? 'Sample data' : ''].filter(Boolean).join(' · ') }
}

// --- images ------------------------------------------------------------------------------------

const SERIF = "'Source Serif 4 Variable', 'Source Serif 4', Charter, Georgia, serif"
const SANS = "'Instrument Sans Variable', system-ui, sans-serif"
const MARGIN = 24
const STRIP = 60
const INLINE = ['fill', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-dasharray', 'opacity', 'font-family', 'font-size', 'font-weight']

const png = (canvas: HTMLCanvasElement) =>
  new Promise<Blob>((done, fail) => canvas.toBlob((b) => (b ? done(b) : fail(new Error('The browser could not make the image.'))), 'image/png'))

/** The 3D view (already at 2×) with the caption strip under it. */
export function captionPng(view: HTMLCanvasElement, cap: Caption, scale = 2): Promise<Blob> {
  const out = document.createElement('canvas')
  out.width = view.width
  out.height = view.height + STRIP * scale
  const g = out.getContext('2d')!
  g.fillStyle = cssColor('--background')
  g.fillRect(0, 0, out.width, out.height)
  g.drawImage(view, 0, 0)
  g.fillStyle = cssColor('--border')
  g.fillRect(0, view.height, out.width, scale)
  const line = (text: string, y: number, font: string, colour: string) => {
    g.font = font
    g.fillStyle = cssColor(colour)
    g.fillText(text, MARGIN * scale, view.height + y * scale, out.width - 2 * MARGIN * scale)
  }
  line(cap.title, 27, `600 ${18 * scale}px ${SERIF}`, '--foreground')
  line(cap.meta, 47, `400 ${12 * scale}px ${SANS}`, '--muted-foreground')
  return png(out)
}

const NS = 'http://www.w3.org/2000/svg'
function el(name: string, attrs: Record<string, string | number>, text?: string): SVGElement {
  const e = document.createElementNS(NS, name)
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v))
  if (text !== undefined) e.textContent = text
  return e
}

/** A copy of an on-screen SVG that draws the same with no stylesheet: theme colours resolved. */
function standalone(source: SVGSVGElement): SVGSVGElement {
  const copy = source.cloneNode(true) as SVGSVGElement
  const from = source.querySelectorAll('*')
  copy.querySelectorAll('*').forEach((to, i) => {
    const style = getComputedStyle(from[i])
    const css = INLINE.map((p) => {
      const v = style.getPropertyValue(p)
      return `${p}:${(p === 'fill' || p === 'stroke') && v !== 'none' ? toRgb(v) : v}`
    })
    to.setAttribute('style', css.join(';'))
    for (const a of ['class', 'tabindex', 'role', 'aria-pressed', 'aria-hidden']) to.removeAttribute(a)
  })
  copy.removeAttribute('class')
  copy.removeAttribute('role')
  copy.setAttribute('overflow', 'visible')
  return copy
}

/** The flows on screen as one self-contained SVG: each under its name, the key, and a caption. */
export function flowSvg(flows: readonly SVGSVGElement[], cap: Caption): { svg: string; width: number; height: number } {
  const ink = cssColor('--foreground')
  const soft = cssColor('--muted-foreground')
  const text = (x: number, y: number, value: string, size = 13, extra: Record<string, string | number> = {}) =>
    el('text', { x, y, 'font-family': SANS, 'font-size': size, fill: soft, ...extra }, value)
  const notes = flows.map((f) => f.getAttribute('data-note') ?? '')
  const policy = flows.some((f) => f.querySelector('[data-wire="policy"]'))
  const suites = [...new Set(flows.map((f) => f.getAttribute('data-suite') ?? ''))]
  const width = Math.ceil(Math.max(420, cap.title.length * 9, cap.meta.length * 6.5, ...notes.map((n) => n.length * 6.5), ...flows.map((f) => Number(f.getAttribute('width'))))) + 2 * MARGIN
  const root = el('svg', { xmlns: NS })
  const paper = el('rect', { width, fill: cssColor('--background') })
  root.append(paper)
  let y = MARGIN
  flows.forEach((flow, i) => {
    root.append(text(MARGIN, y + 11, flow.getAttribute('aria-label') ?? '', 13, { 'font-weight': 600, fill: ink }))
    y += 26
    const copy = standalone(flow)
    copy.removeAttribute('aria-label')
    copy.setAttribute('x', String(MARGIN))
    copy.setAttribute('y', String(y))
    root.append(copy)
    y += Number(flow.getAttribute('height')) + 20
    if (notes[i]) {
      root.append(text(MARGIN, y, notes[i], 12))
      y += 20
    }
  })
  const key = (label: string, dashed: boolean) => {
    root.append(el('path', { d: `M${MARGIN} ${y + 4}h32`, stroke: soft, 'stroke-width': 1.5, ...(dashed && { 'stroke-dasharray': '4 4' }) }), text(MARGIN + 42, y + 8, label))
    y += 18
  }
  key(statedBy(suites.length === 1 ? suites[0] : undefined), false)
  if (policy) key(RULE, true)
  y += 10
  root.append(
    el('path', { d: `M0 ${y}h${width}`, stroke: cssColor('--border') }),
    el('text', { x: MARGIN, y: y + 27, 'font-family': SERIF, 'font-size': 18, 'font-weight': 600, fill: ink }, cap.title),
    text(MARGIN, y + 47, cap.meta, 12),
  )
  const height = Math.ceil(y + STRIP)
  paper.setAttribute('height', String(height))
  for (const [k, v] of Object.entries({ width, height, viewBox: `0 0 ${width} ${height}` })) root.setAttribute(k, String(v))
  return { svg: new XMLSerializer().serializeToString(root), width, height }
}

export async function svgPng({ svg, width, height }: { svg: string; width: number; height: number }, scale = 2): Promise<Blob> {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    const out = document.createElement('canvas')
    out.width = width * scale
    out.height = height * scale
    out.getContext('2d')!.drawImage(img, 0, 0, out.width, out.height)
    return await png(out)
  } finally {
    URL.revokeObjectURL(url)
  }
}

// --- the menu's items --------------------------------------------------------------------------

export interface ExportItem {
  label: string
  /** Why it cannot be used right now. */
  off?: string
  /** Lines under the label: what to know before taking it. */
  notes?: string[]
  /** Said when it worked, where nothing else shows it. */
  done?: string
  run: () => unknown
}

const TYPES: Record<string, string> = { csv: 'text/csv', json: 'application/json', md: 'text/markdown', svg: 'image/svg+xml' }

export const saveFile = (title: string, ext: keyof typeof TYPES, text: string) => download(text, fileName(title, ext), TYPES[ext])

const captionOf = (title: string, suites: readonly string[]) => caption(title, suites, getSettings().mock || getSettings().usingFallback)

/** PNG of the 3D view, when one is drawn. */
export function graphPng(graph: { current: Graph3DHandle | null }, title: string, suites: readonly string[]): ExportItem {
  return {
    label: 'PNG (current view)',
    off: graph.current ? undefined : 'The 3D graph is not on screen',
    run: async () => {
      const view = graph.current?.snapshot()
      if (view) download(await captionPng(view, captionOf(title, suites)), fileName(title, 'png'))
    },
  }
}

/** SVG and PNG of the flows drawn under `root`. */
export function flowItems(root: HTMLElement | null, title: string, suites: readonly string[]): ExportItem[] {
  const flows = [...(root?.querySelectorAll<SVGSVGElement>('svg[data-flow]') ?? [])]
  const off = flows.length ? undefined : 'No drawing in this view'
  const draw = () => flowSvg(flows, captionOf(title, suites))
  return [
    { label: 'SVG', off, run: () => saveFile(title, 'svg', draw().svg) },
    { label: 'PNG', off, run: async () => download(await svgPng(draw()), fileName(title, 'png')) },
  ]
}
