import type { ReactNode } from 'react'
import { ExternalLink, MessageSquarePlus, X } from 'lucide-react'
import { NodeLink } from '@/components/node-link'
import { Button } from '@/components/ui/button'
import type { GNode } from '@/lib/graph'
import { suiteLabel } from '@/lib/suites'

interface Props {
  node: GNode
  /** Page-specific buttons go in `children` (e.g. "Expand" on the map). */
  children?: ReactNode
  onClose: () => void
  /** Fills the composer with a question about this node (e.g. "tell me more about X"), instead
   *  of navigating anywhere. Omitted outside the canvas, where there is no composer to fill. */
  onAsk?: (node: GNode) => void
}

/** Side panel for the node selected on a graph. */
export function NodePanel({ node, children, onClose, onAsk }: Props) {
  return (
    <aside aria-label="Selected node" className="space-y-3 px-4 py-3">
      <div className="flex items-center gap-2 text-[13px] text-muted-foreground">
        <span className="flex-1">{node.kind} in {suiteLabel(node.suite)}{node.stop ? `, stop ${node.stop}` : ''}</span>
        <Button variant="ghost" size="icon-sm" aria-label="Close details" onClick={onClose}><X aria-hidden /></Button>
      </div>
      <h2 className="font-serif text-[21px] font-semibold leading-tight">{node.label}</h2>
      <div className="flex flex-wrap gap-1.5">
        {children}
        {onAsk && (
          <Button type="button" size="sm" variant="outline" onClick={() => onAsk(node)}>
            <MessageSquarePlus aria-hidden /> Ask about this
          </Button>
        )}
        <NodeLink id={node.id} label={node.label} className="inline-flex h-7 items-center rounded-md border bg-card px-2.5 text-[0.8rem] font-medium hover:bg-muted">
          Open node card
        </NodeLink>
      </div>
      {node.cite && (
        <p className="break-all text-xs text-muted-foreground">
          Source:{' '}
          {/^https?:\/\//.test(node.cite) ? (
            <a href={node.cite} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary underline underline-offset-2">
              {node.cite} <ExternalLink className="size-3" aria-hidden />
            </a>
          ) : (
            node.cite
          )}
        </p>
      )}
    </aside>
  )
}
