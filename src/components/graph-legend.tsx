import { kindCategory } from '@/lib/graph'
import { kindName } from '@/lib/graph-layout'
import { cn } from '@/lib/utils'

const DOT = { occupation: 'bg-kind-occupation', skill: 'bg-kind-skill', task: 'bg-kind-task', software: 'bg-kind-software', other: 'bg-kind-group' }

/** The mark a kind has on the graph. Groups are hollow rings. */
export function KindDot({ kind }: { kind: string }) {
  return <span aria-hidden className={cn('size-2.5 shrink-0 rounded-full', /group|category/i.test(kind) ? 'border-2 border-kind-group' : DOT[kindCategory(kind)])} />
}

const plural = (name: string) => (name === 'Software' ? name : name.endsWith('y') ? `${name.slice(0, -1)}ies` : `${name}s`)

interface Props {
  /** One entry per node on screen. */
  kinds: string[]
  hidden?: ReadonlySet<string>
  /** Without it the legend is only a key. */
  onToggle?: (kind: string) => void
  /** What size and rings mean. */
  sentence?: string
}

export function GraphLegend({ kinds, hidden, onToggle, sentence }: Props) {
  const counts = new Map<string, number>()
  for (const k of kinds) counts.set(k, (counts.get(k) ?? 0) + 1)
  return (
    <div className="text-[13px]">
      <ul aria-label="Node kinds">
        {[...counts].sort((a, b) => b[1] - a[1]).map(([kind, n]) => {
          const off = hidden?.has(kind)
          const row = (
            <>
              <span className={cn('flex', off && 'opacity-25')}><KindDot kind={kind} /></span>
              <span className={cn('flex-1 text-left', off && 'text-muted-foreground line-through')}>{plural(kindName(kind))}</span>
              <span className="tabular-nums text-muted-foreground">{n}</span>
            </>
          )
          return (
            <li key={kind}>
              {onToggle ? (
                <button type="button" aria-pressed={!off} onClick={() => onToggle(kind)} className="-mx-1 flex w-[calc(100%+0.5rem)] items-center gap-2 rounded px-1 py-0.5 hover:bg-muted">{row}</button>
              ) : (
                <span className="flex items-center gap-2 py-0.5">{row}</span>
              )}
            </li>
          )
        })}
      </ul>
      {sentence && <p className="mt-1.5 text-xs leading-snug text-muted-foreground">{sentence}</p>}
    </div>
  )
}
