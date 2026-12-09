import { NodeLink } from '@/components/node-link'
import { suiteLabel } from '@/lib/suites'

interface Props {
  id: string
  label: string
  kind: string
  suite: string
  confidence?: number | null
}

/** A taxonomy node as a quiet link. It opens that node's card. */
export function NodeChip({ id, label, kind, suite, confidence }: Props) {
  return (
    <NodeLink
      id={id}
      label={label}
      className="-ml-1.5 inline-flex max-w-full items-baseline gap-1.5 rounded-md px-1.5 py-0.5 text-left text-sm hover:bg-muted"
    >
      <span className="truncate font-serif text-[15px]">{label}</span>
      <span className="shrink-0 text-xs text-muted-foreground">
        {kind} {'·'} {suiteLabel(suite)}
        {typeof confidence === 'number' ? ` · ${Math.round(confidence * 100)}%` : ''}
      </span>
    </NodeLink>
  )
}
