import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { KindDot } from '@/components/graph-legend'
import type { GNode } from '@/lib/graph'
import { ringName, type StageMode } from '@/lib/graph-layout'

interface Props {
  /** Already in ring order (`orderNodes`). */
  nodes: GNode[]
  rings: Map<string, number>
  degree: Map<string, number>
  mode: StageMode
  selectedId: string | null
  onChoose: (id: string) => void
  /** The arrow keys moved to this node (announced by the stage). */
  onActive: (node: GNode) => void
  /** Esc: back to the whole map. */
  onEscape: () => void
  autoFocus?: boolean
}

/** The keyboard and screen-reader way into the graph: a listbox of its nodes, grouped by ring. */
export function NodeList({ nodes, rings, degree, mode, selectedId, onChoose, onActive, onEscape, autoFocus }: Props) {
  const uid = useId()
  const list = useRef<HTMLDivElement>(null)
  const [cursor, setCursor] = useState(selectedId)
  const [seen, setSeen] = useState(selectedId)
  // A pick made on the graph moves the list's cursor with it.
  if (selectedId !== seen) {
    setSeen(selectedId)
    if (selectedId) setCursor(selectedId)
  }
  const at = Math.max(0, nodes.findIndex((n) => n.id === cursor))
  const optionId = (i: number) => `${uid}-${i}`
  const outer = Math.max(0, ...rings.values())
  const groups = new Map<number, GNode[]>()
  for (const n of nodes) groups.set(rings.get(n.id) ?? 0, [...(groups.get(rings.get(n.id) ?? 0) ?? []), n])

  useEffect(() => {
    if (autoFocus) list.current?.focus()
  }, [autoFocus])
  useEffect(() => {
    document.getElementById(`${uid}-${at}`)?.scrollIntoView({ block: 'nearest' })
  }, [at, uid])

  function keys(e: KeyboardEvent) {
    const next = e.key === 'ArrowDown' ? at + 1 : e.key === 'ArrowUp' ? at - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? nodes.length - 1 : null
    if (next !== null) {
      e.preventDefault()
      const node = nodes[Math.max(0, Math.min(nodes.length - 1, next))]
      if (!node) return
      setCursor(node.id)
      onActive(node)
    } else if ((e.key === 'Enter' || e.key === ' ') && nodes[at]) {
      e.preventDefault()
      onChoose(nodes[at].id)
    } else if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      onEscape()
    }
  }

  return (
    <div
      ref={list}
      role="listbox"
      tabIndex={0}
      aria-label="Nodes"
      aria-activedescendant={nodes.length ? optionId(at) : undefined}
      onKeyDown={keys}
      className="group/list min-h-0 flex-1 overflow-y-auto px-1.5 pb-2"
    >
      {[...groups].map(([ring, members]) => (
        <div key={ring} role="group" aria-labelledby={`${uid}-ring-${ring}`}>
          <p id={`${uid}-ring-${ring}`} role="presentation" className="px-1.5 pb-0.5 pt-2 text-xs text-muted-foreground">{ringName(ring, mode, outer)}</p>
          {members.map((n) => {
            const i = nodes.indexOf(n)
            return (
              <div
                key={n.id}
                id={optionId(i)}
                role="option"
                aria-selected={n.id === selectedId}
                onClick={() => {
                  setCursor(n.id)
                  onChoose(n.id)
                }}
                className={`flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-sm hover:bg-muted aria-selected:bg-muted aria-selected:shadow-[inset_2px_0_0_var(--foreground)] ${i === at ? 'group-focus-visible/list:outline-2 group-focus-visible/list:-outline-offset-2 group-focus-visible/list:outline-ring' : ''}`}
              >
                <KindDot kind={n.kind} />
                <span className="min-w-0 flex-1">{n.stop ? `${n.stop}. ` : ''}{n.label}</span>
                <span className="text-xs tabular-nums text-muted-foreground">{degree.get(n.id) ?? 0}</span>
              </div>
            )
          })}
        </div>
      ))}
    </div>
  )
}
