import { NodeLink } from '@/components/node-link'
import { suiteLabel } from '@/lib/suites'

interface Props {
  id: string
  label: string
  kind: string
  suite: string
  confidence?: number | null
}

/** A taxonomy node as a chip. It opens that node's card. */
export function NodeChip({ id, label, kind, suite, confidence }: Props) {
  return (
    <NodeLink
      id={id}
      label={label}
      className="inline-flex max-w-full items-baseline gap-1.5 rounded-full border bg-card px-3 py-1 text-sm transition-colors hover:border-primary hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
    >
      <span className="truncate font-medium">{label}</span>
      <span className="shrink-0 text-xs text-muted-foreground">
        {kind} {'·'} {suiteLabel(suite)}
        {typeof confidence === 'number' ? ` · ${Math.round(confidence * 100)}%` : ''}
      </span>
    </NodeLink>
  )
}
