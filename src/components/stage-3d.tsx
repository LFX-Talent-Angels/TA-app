import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ComponentType, type KeyboardEvent, type ReactNode, type RefObject } from 'react'
import { LocateFixed, Pause, Play, X, ZoomIn, ZoomOut } from 'lucide-react'
import type { Graph3DHandle, Graph3DProps } from '@/components/graph-3d'
import { GraphLegend } from '@/components/graph-legend'
import { NodeList } from '@/components/node-list'
import { NodePanel } from '@/components/node-panel'
import { Button } from '@/components/ui/button'
import type { GNode, Graph } from '@/lib/graph'
import { degrees, kindName, linkCount, orderNodes, ringsOf, type StageMode } from '@/lib/graph-layout'
import { cn } from '@/lib/utils'

// three.js lives only in this chunk. If it cannot load, fall back to the list.
const Graph3D = lazy<ComponentType<Graph3DProps>>(() =>
  import('@/components/graph-3d').catch(() => ({
    default: function Failed({ onFail }: Graph3DProps) {
      useEffect(() => onFail(), [onFail])
      return null
    },
  })),
)

let webgl: boolean | undefined
const hasWebGL = () => (webgl ??= !!document.createElement('canvas').getContext('webgl2'))

const SENTENCE: Record<StageMode, string> = {
  map: 'Size shows how connected a node is. Each ring is one step from the start.',
  market: 'Size shows how connected a node is. Your items are on the outer ring; what connects them is inside.',
}

interface Props {
  graph: Graph
  mode: StageMode
  /** Names this drawing, so its node positions survive a tab switch. */
  memo: string
  selectedId: string | null
  onSelect: (id: string | null) => void
  /** The title block floating over the top left of the graph. */
  head: ReactNode
  /** Only where the graph can grow (a map). */
  onExpand?: (node: GNode) => void
  expanding?: boolean
  note?: string | null
  /** Sizes the stage where something sits above it. */
  className?: string
  /** For the panel's export menu: null while the graph is not drawn. */
  graphRef?: RefObject<Graph3DHandle | null>
}

/** A 3D graph, edge to edge, with its controls floating on it and the details over the right edge. */
export function Stage3D({ graph, mode, memo, selectedId, onSelect, head, onExpand, expanding, note, className, graphRef }: Props) {
  const own = useRef<Graph3DHandle>(null)
  const handle = graphRef ?? own
  const [focus, setFocus] = useState(true)
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set())
  const [listOpen, setListOpen] = useState(false)
  const [turning, setTurning] = useState(true)
  const [failed, setFailed] = useState(() => !hasWebGL())
  const [touched, setTouched] = useState(false)
  const [said, setSaid] = useState('')
  const stillness = matchMedia('(prefers-reduced-motion: reduce)').matches

  const rings = useMemo(() => ringsOf(graph.nodes, mode), [graph, mode])
  const degree = useMemo(() => degrees(graph.edges), [graph])
  const ordered = useMemo(() => orderNodes(graph.nodes.filter((n) => !hidden.has(n.kind)), rings), [graph, rings, hidden])
  const node = graph.nodes.find((n) => n.id === selectedId) ?? null
  const describe = (n: GNode) => `${n.label}, ${kindName(n.kind).toLowerCase()}, ${linkCount(degree.get(n.id) ?? 0)}`

  function choose(id: string | null) {
    setFocus(true)
    onSelect(id)
    const next = graph.nodes.find((n) => n.id === id)
    setSaid(next ? describe(next) : 'Whole map')
    if (next) setTouched(true)
  }

  function keys(e: KeyboardEvent) {
    if (e.defaultPrevented || (e.target as HTMLElement).closest('input, textarea, select')) return
    if (e.key === 'Escape' && node) {
      e.preventDefault() // or the chat takes Esc as "stop"
      choose(null)
    } else if ((e.key === '[' || e.key === ']') && ordered.length) {
      e.preventDefault()
      const i = ordered.findIndex((n) => n.id === selectedId)
      const step = e.key === ']' ? 1 : -1
      choose(ordered[i < 0 ? (step > 0 ? 0 : ordered.length - 1) : (i + step + ordered.length) % ordered.length].id)
    }
  }

  const toggle = (kind: string) =>
    setHidden((h) => {
      const next = new Set(h)
      if (!next.delete(kind)) next.add(kind)
      return next
    })

  const showList = failed || listOpen
  // With the list and the details both open, each gets narrower so the graph keeps room between them.
  const tight = showList && node !== null
  const clearDetails = tight ? 'right-[16rem]' : 'right-[19rem]'
  const box = 'pointer-events-auto rounded-[10px] border bg-card/90'

  return (
    <div onKeyDown={keys} className={cn('relative -mx-5 -mt-5 h-[max(26rem,calc(100svh-7.5rem))] overflow-hidden', className)}>
      {!failed && (
        <div
          role="group"
          tabIndex={0}
          aria-label={`3D graph of ${graph.nodes.length} nodes and ${graph.edges.length} links. Press [ or ] to step through nodes, Escape for the whole map. The Nodes button lists them.`}
          onPointerDown={() => setTouched(true)}
          className="absolute inset-0 focus-visible:-outline-offset-2"
        >
          <Suspense fallback={<p role="status" className="grid h-full place-items-center text-sm text-muted-foreground">Drawing the graph{'…'}</p>}>
            <Graph3D
              ref={handle}
              nodes={graph.nodes}
              edges={graph.edges}
              rings={rings}
              mode={mode}
              memo={memo}
              selectedId={selectedId}
              focus={focus}
              hidden={hidden}
              turning={turning}
              insetLeft={listOpen ? (tight ? 208 : 272) : 0}
              insetRight={node ? (tight ? 240 : 288) : 0}
              onSelect={(id) => {
                // A click on empty space leaves focus; in "Whole map" the panel stays.
                if (id || focus) choose(id)
              }}
              onFail={() => setFailed(true)}
            />
          </Suspense>
        </div>
      )}

      <div className={cn('pointer-events-none absolute bottom-4 left-4 top-4 flex flex-col items-start gap-2', node ? clearDetails : 'right-16')}>
        <div className="max-w-xl [&_a]:pointer-events-auto [&_button]:pointer-events-auto">
          {head}
          {failed ? (
            <p role="status" className="mt-1 text-[13px] text-muted-foreground">3D view needs WebGL; showing the list.</p>
          ) : (
            !touched && <p className="mt-1 text-xs text-muted-foreground">Drag to turn, scroll to zoom, click a node to focus it.</p>
          )}
        </div>
        {node && !failed && (
          <div className={cn(box, 'flex flex-wrap items-center gap-2 py-1 pl-2.5 pr-1 text-[13px]')} data-testid="focus-bar">
            <span><strong className="font-semibold">{node.label}:</strong> <span className="tabular-nums text-muted-foreground">{degree.get(node.id) ?? 0} of {linkCount(graph.edges.length)}</span></span>
            <span className="inline-flex rounded-md bg-muted p-0.5">
              {([['Focus', true], ['Whole map', false]] as const).map(([label, value]) => (
                <button key={label} type="button" aria-pressed={focus === value} onClick={() => setFocus(value)} className="rounded px-2 py-0.5 text-muted-foreground aria-pressed:bg-card aria-pressed:text-foreground">{label}</button>
              ))}
            </span>
          </div>
        )}
        {showList ? (
          <div className={cn(box, 'flex min-h-0 flex-1 flex-col bg-card', tight ? 'w-48' : 'w-64')}>
            <div className="flex items-center gap-2 py-1 pl-3 pr-1 text-sm font-semibold">
              <span className="flex-1">Nodes</span>
              {!failed && <Button variant="ghost" size="icon-sm" aria-label="Close the list" onClick={() => setListOpen(false)}><X aria-hidden /></Button>}
            </div>
            <NodeList nodes={ordered} rings={rings} degree={degree} mode={mode} selectedId={selectedId} autoFocus={listOpen} onChoose={choose} onActive={(n) => setSaid(describe(n))} onEscape={() => choose(null)} />
          </div>
        ) : null}
        {!showList && (
          <div className={cn(box, 'mt-auto w-60 px-3 py-2')} role="region" aria-label="Legend">
            <GraphLegend kinds={graph.nodes.map((n) => n.kind)} hidden={hidden} onToggle={toggle} sentence={SENTENCE[mode]} />
          </div>
        )}
      </div>

      {!failed && (
        <div role="toolbar" aria-label="Graph view" className={cn('absolute bottom-4 flex flex-col items-stretch gap-0.5 rounded-[9px] border bg-card p-0.5 text-muted-foreground', node ? clearDetails : 'right-4')}>
          <Button size="sm" variant="ghost" aria-pressed={listOpen} onClick={() => setListOpen((o) => !o)} className="aria-pressed:bg-muted aria-pressed:text-foreground">Nodes</Button>
          <Button size="sm" variant="ghost" title="Remove pins and lay the graph out again" onClick={() => handle.current?.tidy()}>Tidy</Button>
          {!stillness && (
            <Button size="icon-sm" variant="ghost" className="self-center" aria-label={turning ? 'Pause turning' : 'Resume turning'} title={turning ? 'Pause turning' : 'Resume turning'} onClick={() => setTurning((t) => !t)}>
              {turning ? <Pause aria-hidden /> : <Play aria-hidden />}
            </Button>
          )}
          <Button size="icon-sm" variant="ghost" className="self-center" aria-label="Zoom in" title="Zoom in" onClick={() => handle.current?.zoom(1.25)}><ZoomIn aria-hidden /></Button>
          <Button size="icon-sm" variant="ghost" className="self-center" aria-label="Zoom out" title="Zoom out" onClick={() => handle.current?.zoom(0.8)}><ZoomOut aria-hidden /></Button>
          <Button
            size="icon-sm"
            variant="ghost"
            className="self-center"
            aria-label="Reset view"
            title="Reset view"
            onClick={() => {
              choose(null)
              requestAnimationFrame(() => handle.current?.reset())
            }}
          >
            <LocateFixed aria-hidden />
          </Button>
        </div>
      )}

      {node && (
        <div className={cn('details-in absolute inset-y-0 right-0 overflow-y-auto border-l bg-background', tight ? 'w-60' : 'w-72')}>
          <NodePanel node={node} graph={graph} onClose={() => choose(null)} onSelect={choose} onExpand={onExpand && (() => onExpand(node))} expanding={expanding} note={note} />
        </div>
      )}
      <p aria-live="polite" className="sr-only">{said}</p>
    </div>
  )
}
