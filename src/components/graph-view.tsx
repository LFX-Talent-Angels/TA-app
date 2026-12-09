import { useEffect, useEffectEvent, useRef } from 'react'
import cytoscape, { type Core, type ElementDefinition, type LayoutOptions, type StylesheetStyle } from 'cytoscape'
import { Maximize2, ZoomIn, ZoomOut } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { GEdge, GNode } from '@/lib/graph'

interface Props {
  nodes: GNode[]
  edges: GEdge[]
  /** concentric by level (map) or a top-down tree (successors). */
  layout: 'concentric' | 'breadthfirst'
  selectedId: string | null
  onSelect: (id: string | null) => void
  label: string
}

// Cytoscape cannot parse oklch(), so each theme colour is read from its CSS variable and
// converted to rgb through a canvas pixel.
const probe = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d', { willReadFrequently: true })

function cssColor(name: string): string {
  const raw = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  if (!probe || !raw) return '#888'
  probe.clearRect(0, 0, 1, 1)
  probe.fillStyle = '#888'
  probe.fillStyle = raw
  probe.fillRect(0, 0, 1, 1)
  const [r, g, b] = probe.getImageData(0, 0, 1, 1).data
  return `rgb(${r},${g},${b})`
}

function makeStyle(): StylesheetStyle[] {
  const c = {
    bg: cssColor('--card'), fg: cssColor('--foreground'), muted: cssColor('--muted-foreground'),
    occ: cssColor('--kind-occupation'), skill: cssColor('--kind-skill'), task: cssColor('--kind-task'), soft: cssColor('--kind-software'),
  }
  return [
    {
      selector: 'node',
      style: {
        'background-color': c.muted, label: 'data(label)', color: c.fg, 'font-size': 10, 'font-family': 'Instrument Sans Variable, sans-serif',
        'text-wrap': 'wrap', 'text-max-width': '110px', 'text-valign': 'bottom', 'text-margin-y': 4, 'text-background-color': c.bg,
        'text-background-opacity': 0.85, 'text-background-padding': '1px', 'min-zoomed-font-size': 8, width: 18, height: 18,
        'border-width': 2, 'border-color': c.bg,
      },
    },
    { selector: 'node[kind = "Occupation"]', style: { 'background-color': c.occ } },
    { selector: 'node[kind = "Skill"], node[kind = "SkillGroup"]', style: { 'background-color': c.skill } },
    { selector: 'node[kind = "Task"]', style: { 'background-color': c.task } },
    { selector: 'node[kind = "Software"]', style: { 'background-color': c.soft } },
    { selector: 'node.start', style: { width: 30, height: 30, 'border-width': 4, 'border-color': c.fg, 'font-weight': 700, 'font-size': 11 } },
    { selector: 'node.on-route', style: { 'border-color': c.fg, 'border-width': 4, width: 24, height: 24 } },
    { selector: 'node:selected', style: { 'border-width': 4, 'border-color': c.fg } },
    {
      selector: 'edge',
      style: {
        width: 1.5, 'line-color': c.muted, 'target-arrow-color': c.muted, 'target-arrow-shape': 'triangle', 'arrow-scale': 0.8,
        'curve-style': 'bezier', opacity: 0.7,
      },
    },
    { selector: 'edge.strength-essential, edge.kind-stated', style: { width: 2.2, 'line-style': 'solid' } },
    { selector: 'edge.strength-optional', style: { 'line-style': 'dashed', width: 1.5 } },
    { selector: 'edge.kind-policy', style: { 'line-style': 'dotted', width: 2.2 } },
    { selector: 'edge.on-route', style: { 'line-color': c.fg, 'target-arrow-color': c.fg, width: 4, opacity: 1 } },
    { selector: '.faded', style: { opacity: 0.15 } },
  ]
}

const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches

function nodeDef(n: GNode): ElementDefinition {
  return {
    group: 'nodes',
    data: { id: n.id, label: n.stop ? `${n.stop}. ${n.label}` : n.label, kind: n.kind, level: n.level },
    classes: [n.isStart ? 'start' : '', n.onRoute ? 'on-route' : ''].filter(Boolean).join(' '),
  }
}

function edgeDef(e: GEdge): ElementDefinition {
  const cls = [e.strength ? `strength-${e.strength}` : '', e.label === 'stated' || e.label === 'policy' ? `kind-${e.label}` : '', e.onRoute ? 'on-route' : '']
  return { group: 'edges', data: { id: e.id, source: e.source, target: e.target }, classes: cls.filter(Boolean).join(' ') }
}

/**
 * Thin Cytoscape wrapper. The cy instance lives in a ref, outside React state. New nodes are
 * added in place; the first batch is laid out, later batches are placed around the node they hang
 * from so what is already on screen does not move. To draw a different graph, change the `key`.
 */
export function GraphView({ nodes, edges, layout, selectedId, onSelect, label }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const cy = useRef<Core | null>(null)
  const select = useEffectEvent(onSelect)

  useEffect(() => {
    const c = cytoscape({ container: host.current, elements: [], style: makeStyle(), minZoom: 0.15, maxZoom: 3 })
    c.on('tap', 'node', (ev) => select(ev.target.id()))
    c.on('tap', (ev) => { if (ev.target === c) select(null) })
    c.on('mouseover', 'node', (ev) => { c.elements().not(ev.target.closedNeighborhood()).addClass('faded') })
    c.on('mouseout', 'node', () => c.elements().removeClass('faded'))
    cy.current = c
    // Dark mode flips the CSS variables: restyle.
    const mo = new MutationObserver(() => c.style(makeStyle()))
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
    // The canvas panel can change size (the splitter, focus mode, the window), which cytoscape
    // does not notice on its own: nudge it to re-measure its container and refit.
    const ro = new ResizeObserver(() => {
      c.resize()
      c.animate({ fit: { eles: c.elements(), padding: 30 } }, { duration: 0 })
    })
    if (host.current) ro.observe(host.current)
    return () => {
      ro.disconnect()
      mo.disconnect()
      c.destroy()
      cy.current = null
    }
  }, [])

  useEffect(() => {
    const c = cy.current
    if (!c) return
    const fresh = nodes.filter((n) => c.getElementById(n.id).empty())
    const freshEdges = edges.filter((e) => c.getElementById(e.id).empty())
    if (!fresh.length && !freshEdges.length) return
    const first = c.nodes().length === 0
    const bb = first ? null : c.nodes().boundingBox()
    const center = bb ? { x: (bb.x1 + bb.x2) / 2, y: (bb.y1 + bb.y2) / 2 } : { x: 0, y: 0 }
    const anchors = new Map<string, string>()
    for (const e of freshEdges) {
      if (!c.getElementById(e.source).empty()) anchors.set(e.target, e.source)
      else if (!c.getElementById(e.target).empty()) anchors.set(e.source, e.target)
    }
    const old = new Set(c.nodes().map((n) => n.id()))
    c.add([...fresh.map(nodeDef), ...freshEdges.map(edgeDef)])

    if (first) {
      const isTree = layout === 'breadthfirst'
      c.layout(
        (isTree
          ? { name: 'breadthfirst', roots: c.nodes().filter((n) => nodes.find((x) => x.id === n.id())?.isStart === true), directed: true, padding: 30, spacingFactor: 1.15, nodeDimensionsIncludeLabels: true, animate: false }
          : { name: 'concentric', concentric: (n) => 100 - Number(n.data('level')), levelWidth: () => 1, minNodeSpacing: 30, padding: 30, spacingFactor: 1.15, animate: false }) as LayoutOptions,
      ).run()
    } else {
      // Fan new nodes out around their anchor, away from the middle of the graph.
      const groups = new Map<string, string[]>()
      for (const n of fresh) {
        const a = anchors.get(n.id)
        const key = a && old.has(a) ? a : ''
        groups.set(key, [...(groups.get(key) ?? []), n.id])
      }
      for (const [anchor, ids] of groups) {
        const p = anchor ? c.getElementById(anchor).position() : center
        const base = Math.atan2(p.y - center.y, p.x - center.x) || 0
        ids.forEach((id, i) => {
          const angle = anchor ? base + ((i - (ids.length - 1) / 2) * Math.PI) / Math.max(ids.length, 3) : (i / ids.length) * Math.PI * 2
          c.getElementById(id).position({ x: p.x + Math.cos(angle) * 110, y: p.y + Math.sin(angle) * 110 })
        })
      }
    }
    if (!first && !reduceMotion()) for (const n of fresh) c.getElementById(n.id).style('opacity', 0).animate({ style: { opacity: 1 } }, { duration: 200, complete: () => { c.getElementById(n.id).removeStyle('opacity') } })
    c.animate({ fit: { eles: c.elements(), padding: 30 } }, { duration: reduceMotion() ? 0 : 250 })
  }, [nodes, edges, layout])

  useEffect(() => {
    const c = cy.current
    if (!c) return
    c.nodes().unselect()
    if (selectedId) c.getElementById(selectedId).select()
  }, [selectedId, nodes])

  const zoomBy = (f: number) => {
    const c = cy.current
    if (c) c.zoom({ level: c.zoom() * f, renderedPosition: { x: c.width() / 2, y: c.height() / 2 } })
  }

  return (
    <div className="relative h-full">
      <div
        ref={host}
        role="img"
        aria-label={label}
        className="h-full w-full"
      />
      <div data-graph-tools className="absolute bottom-4 right-4 flex flex-col gap-0.5 rounded-lg border bg-background p-0.5">
        <Button size="icon-sm" variant="ghost" aria-label="Zoom in" title="Zoom in" onClick={() => zoomBy(1.3)}><ZoomIn /></Button>
        <Button size="icon-sm" variant="ghost" aria-label="Zoom out" title="Zoom out" onClick={() => zoomBy(1 / 1.3)}><ZoomOut /></Button>
        <Button size="icon-sm" variant="ghost" aria-label="Fit graph to view" title="Fit graph to view" onClick={() => cy.current?.animate({ fit: { eles: cy.current.elements(), padding: 30 } }, { duration: reduceMotion() ? 0 : 150 })}>
          <Maximize2 />
        </Button>
      </div>
    </div>
  )
}
