import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { ExternalLink } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import type { GNode } from '@/lib/graph'
import { nodeHref, suiteLabel } from '@/lib/suites'

/** Side panel for the node selected on a graph. Page-specific buttons go in `children`. */
export function NodePanel({ node, children }: { node: GNode; children?: ReactNode }) {
  return (
    <aside aria-label="Selected node" className="space-y-3 rounded-lg border bg-card p-4">
      <div className="flex flex-wrap gap-1.5">
        <Badge>{node.kind}</Badge>
        <Badge variant="secondary">{suiteLabel(node.suite)}</Badge>
        {node.stop ? <Badge variant="outline">Stop {node.stop}</Badge> : null}
      </div>
      <h2 className="text-lg font-semibold leading-snug">{node.label}</h2>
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
        <Link to={nodeHref(node.id)} className="inline-flex h-7 items-center rounded-md border px-2.5 text-sm font-medium hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring">
          Open node card
        </Link>
        {children}
      </div>
    </aside>
  )
}
