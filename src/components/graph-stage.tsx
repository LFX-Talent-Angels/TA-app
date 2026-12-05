import { useEffect, useRef, useState, type ReactNode } from 'react'
import { GraphView } from '@/components/graph-view'
import { KindLegend } from '@/components/kind-legend'
import type { GEdge, GNode } from '@/lib/graph'
import { cn } from '@/lib/utils'

interface Props {
  nodes: GNode[]
  edges: GEdge[]
  layout: 'concentric' | 'breadthfirst'
  label: string
  selectedId: string | null
  onSelect: (id: string | null) => void
  /** The details panel for the selected node; null when nothing is selected. */
  panel: ReactNode
}

/** The graph, edge to edge, with its controls floating on it and the details sliding over the right edge. */
export function GraphStage({ nodes, edges, layout, label, selectedId, onSelect, panel }: Props) {
  const stage = useRef<HTMLDivElement>(null)
  const [touched, setTouched] = useState(false)
  if (selectedId && !touched) setTouched(true)

  // A pick from the list view below must bring the panel into sight.
  useEffect(() => {
    if (selectedId) stage.current?.scrollIntoView({ block: 'nearest' })
  }, [selectedId])

  return (
    <div ref={stage} className={cn('relative -mx-5 h-[max(24rem,calc(100svh-13rem))] overflow-hidden', panel && '[&_[data-graph-tools]]:right-[18.5rem]')}>
      <GraphView nodes={nodes} edges={edges} layout={layout} selectedId={selectedId} onSelect={onSelect} label={label} />
      {!touched && <p className="pointer-events-none absolute left-5 top-0 text-xs text-muted-foreground">Drag to move, scroll to zoom, click a node to see its details.</p>}
      <div className="absolute bottom-4 left-4 max-w-56 rounded-lg border bg-background px-3 py-2">
        <KindLegend kinds={[...new Set(nodes.map((n) => n.kind))]} />
      </div>
      {panel && <div className="details-in absolute inset-y-0 right-0 w-72 overflow-y-auto border-l bg-background">{panel}</div>}
    </div>
  )
}
