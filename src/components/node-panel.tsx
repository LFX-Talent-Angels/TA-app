import type { ReactNode } from 'react'
import { ExternalLink, MessageSquarePlus } from 'lucide-react'
import { NodeLink } from '@/components/node-link'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import type { GNode } from '@/lib/graph'
import { suiteLabel } from '@/lib/suites'

interface Props {
  node: GNode
  /** Page-specific buttons go in `children` (e.g. "Expand" on the map). */
  children?: ReactNode
  /** Fills the composer with a question about this node (e.g. "tell me more about X"), instead
   *  of navigating anywhere. Omitted outside the canvas, where there is no composer to fill. */
  onAsk?: (node: GNode) => void
}

/** Side panel for the node selected on a graph. */
export function NodePanel({ node, children, onAsk }: Props) {
  return (
    <aside aria-label="Selected node" className="space-y-2.5 rounded-lg border bg-card p-3">
      <div className="flex flex-wrap gap-1.5">
        <Badge>{node.kind}</Badge>
        <Badge variant="secondary">{suiteLabel(node.suite)}</Badge>
        {node.stop ? <Badge variant="outline">Stop {node.stop}</Badge> : null}
      </div>
      <h2 className="text-base font-semibold leading-snug">{node.label}</h2>
      {node.cite && (
        <p className="break-all text-xs text-muted-foreground">
          Source:{' '}
          {/^https?:\/\//.test(node.cite) ? (
            <a href={node.cite} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 underline underline-offset-2">
              {node.cite} <ExternalLink className="size-3" aria-hidden />
            </a>
          ) : (
            node.cite
          )}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <NodeLink id={node.id} label={node.label} className="inline-flex h-7 items-center rounded-md border px-2.5 text-sm font-medium hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring">
          Open node card
        </NodeLink>
        {onAsk && (
          <Button type="button" size="sm" variant="outline" onClick={() => onAsk(node)}>
            <MessageSquarePlus aria-hidden /> Ask about this
          </Button>
        )}
        {children}
      </div>
    </aside>
  )
}
