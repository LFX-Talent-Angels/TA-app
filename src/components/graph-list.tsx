import { useState } from 'react'
import type { Graph } from '@/lib/graph'
import { suiteLabel } from '@/lib/suites'

interface Props {
  graph: Graph
  selectedId: string | null
  onSelect: (id: string) => void
}

/** The same nodes and edges as the canvas, as text, for keyboard and screen-reader users. */
export function GraphList({ graph, selectedId, onSelect }: Props) {
  const [open, setOpen] = useState(false)
  const name = new Map(graph.nodes.map((n) => [n.id, n.label]))
  return (
    <details onToggle={(e) => setOpen(e.currentTarget.open)} className="rounded-lg border bg-card p-3">
      <summary className="cursor-pointer select-none text-sm font-medium">List view ({graph.nodes.length} nodes, {graph.edges.length} links)</summary>
      {open && (
        <div className="mt-3 grid gap-6 md:grid-cols-2">
          <section aria-label="Nodes">
            <h3 className="text-sm font-semibold">Nodes</h3>
            <ul className="mt-1.5 max-h-80 space-y-0.5 overflow-auto">
              {graph.nodes.map((n) => (
                <li key={n.id}>
                  <button
                    type="button"
                    onClick={() => onSelect(n.id)}
                    aria-pressed={n.id === selectedId}
                    className="w-full rounded px-2 py-1 text-left text-sm hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring aria-pressed:bg-accent aria-pressed:font-medium"
                  >
                    {n.stop ? `${n.stop}. ` : ''}{n.label} <span className="text-xs text-muted-foreground">{n.kind} {'·'} {suiteLabel(n.suite)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
          <section aria-label="Links">
            <h3 className="text-sm font-semibold">Links</h3>
            <ul className="mt-1.5 max-h-80 space-y-1 overflow-auto text-sm">
              {graph.edges.map((e) => (
                <li key={e.id}>
                  {name.get(e.source)} {'→'} {name.get(e.target)}{' '}
                  <span className="text-xs text-muted-foreground">({e.label}{e.strength ? `, ${e.strength}` : ''})</span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}
    </details>
  )
}
