import { kindCategory, type KindCategory } from '@/lib/graph'

const META: Record<KindCategory, { name: string; swatch: string }> = {
  occupation: { name: 'Occupation', swatch: 'bg-kind-occupation' },
  skill: { name: 'Skill', swatch: 'bg-kind-skill' },
  task: { name: 'Task', swatch: 'bg-kind-task' },
  software: { name: 'Software', swatch: 'bg-kind-software' },
  other: { name: 'Other', swatch: 'bg-muted-foreground' },
}

/** Colour key for the node kinds actually on screen. */
export function KindLegend({ kinds }: { kinds: string[] }) {
  const cats = new Map<KindCategory, Set<string>>()
  for (const k of kinds) cats.set(kindCategory(k), (cats.get(kindCategory(k)) ?? new Set()).add(k))
  return (
    <ul aria-label="Node colours" className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
      {(Object.keys(META) as KindCategory[]).filter((c) => cats.has(c)).map((c) => (
        <li key={c} className="flex items-center gap-1.5">
          <span aria-hidden className={`size-3 rounded-full ${META[c].swatch}`} />
          {c === 'other' ? `Other (${[...cats.get(c)!].join(', ')})` : META[c].name}
        </li>
      ))}
    </ul>
  )
}
