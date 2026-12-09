import { useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react'
import { fitColumns, layoutFlow, LINE, PAD, type Flow } from '@/lib/flow-layout'
import { RULE, statedBy } from '@/lib/reasons'
import { cn } from '@/lib/utils'

interface Props extends Flow {
  /** What the drawing shows, for screen readers. */
  label: string
  selectedId?: string | null
  /** Said under the drawing in an exported image. */
  /** The taxonomy the stated links come from. */
  suite?: string
  note?: string
  onSelect: (id: string, label: string) => void
}

/** Enter and Space act on an SVG button as on a real one. */
const press = (run: (from: Element) => void) => ({
  role: 'button',
  tabIndex: 0,
  onClick: (e: MouseEvent) => run(e.currentTarget),
  onKeyDown: (e: KeyboardEvent) => {
    if (e.key !== 'Enter' && e.key !== ' ') return
    e.preventDefault()
    run(e.currentTarget)
  },
})

function Line({ dashed }: { dashed?: boolean }) {
  return (
    <svg width="34" height="8" aria-hidden className="shrink-0 stroke-muted-foreground">
      <path d="M1 4h32" strokeWidth="1.5" strokeDasharray={dashed ? '4 4' : undefined} />
    </svg>
  )
}

/** A left-to-right flow in plain SVG: solid where the taxonomy states the link, dashed where it
 *  is a Talent Angels rule. Every node is a button. */
export function FlowView({ columns, edges, label, selectedId, note, suite, onSelect }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const [available, setAvailable] = useState(800)
  const [open, setOpen] = useState<ReadonlySet<number>>(new Set())

  useLayoutEffect(() => {
    const el = box.current!
    const watch = new ResizeObserver(() => setAvailable(el.clientWidth - 4))
    watch.observe(el)
    return () => watch.disconnect()
  }, [])

  const size = fitColumns(available, columns)
  const { width } = size
  const flow = layoutFlow(columns, edges, size, open, selectedId)

  function expand(from: Element, col: number, firstId: string) {
    const svg = from.closest('svg')
    setOpen((o) => new Set(o).add(col))
    // The "+N more" button goes away: focus moves to the first row it revealed.
    requestAnimationFrame(() => svg?.querySelector<SVGGElement>(`[data-node="${CSS.escape(firstId)}"]`)?.focus())
  }

  return (
    <div className="space-y-4">
      <div ref={box} className="overflow-x-auto p-0.5">
        <svg data-flow data-suite={suite} data-note={note} width={flow.width} height={flow.height} role="group" aria-label={label} className="block overflow-visible">
          <g fill="none" className="stroke-muted-foreground" aria-hidden>
            {flow.wires.map((w) => (
              <path key={w.d} d={w.d} data-wire={w.stated ? 'stated' : 'policy'} strokeWidth={w.stated ? 1.5 : 1.1} strokeOpacity={w.stated ? 0.9 : 0.5} strokeDasharray={w.stated ? undefined : '4 4'} />
            ))}
          </g>
          {flow.columns.map((c, col) => (
            <g key={c.title} role="group" aria-label={c.title} data-testid="flow-column">
              <text x={c.x} y={c.y} className="fill-muted-foreground text-[12.5px] font-medium">{c.title}</text>
              {c.boxes.map((n) => (
                <g
                  key={n.id}
                  transform={`translate(${n.x} ${n.y})`}
                  data-node={n.id}
                  className={cn('flow-node', !n.plain && 'cursor-pointer')}
                  aria-label={n.label}
                  {...(!n.plain && { ...press(() => onSelect(n.id, n.label)), 'aria-pressed': n.id === selectedId })}
                >
                  <rect width={n.w} height={n.h} rx="8" className={n.end ? 'fill-foreground stroke-foreground' : 'fill-background stroke-border'} />
                  <text className={cn('font-serif text-[15px]', n.end ? 'fill-background font-semibold' : 'fill-foreground')}>
                    {n.lines.map((line, i) => <tspan key={i} x={PAD} y={21 + i * LINE}>{line}</tspan>)}
                  </text>
                </g>
              ))}
              {c.more && (
                <g className="flow-more cursor-pointer" aria-label={`Show ${c.more.count} more in ${c.title}`} {...press((from) => expand(from, col, c.more!.firstId))}>
                  <rect x={c.x} y={c.more.y} width={width} height="20" rx="4" className="fill-transparent" />
                  <text x={c.x + PAD} y={c.more.y + 14} className="fill-muted-foreground text-[13px]">+{c.more.count} more</text>
                </g>
              )}
              {c.unsent && <text x={c.x + PAD} y={c.unsent.y + 14} className="fill-muted-foreground text-[13px]">{c.unsent.count} more not listed</text>}
            </g>
          ))}
        </svg>
      </div>
      <section aria-label="Key" className="flex flex-wrap gap-x-6 gap-y-1 text-[13px] text-muted-foreground">
        <span className="flex items-center gap-2"><Line /> {statedBy(suite)}</span>
        {edges.some((e) => !e.stated) && <span className="flex items-center gap-2"><Line dashed /> {RULE}</span>}
      </section>
    </div>
  )
}
