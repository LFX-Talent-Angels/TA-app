import { useState } from 'react'
import { ExternalLink, Loader2, X } from 'lucide-react'
import { KindDot } from '@/components/graph-legend'
import { NodeLink } from '@/components/node-link'
import { Button } from '@/components/ui/button'
import { useWorkspace } from '@/components/workspace'
import type { GNode, Graph } from '@/lib/graph'
import { connections, kindName, linkCount } from '@/lib/graph-layout'
import { nodeHref, suiteLabel } from '@/lib/suites'

interface Props {
  node: GNode
  graph: Graph
  onClose: () => void
  /** Walks to a linked node. */
  onSelect: (id: string) => void
  /** Only where the graph can grow (a map). */
  onExpand?: () => void
  expanding?: boolean
  note?: string | null
}

/** Side panel for the node selected on a graph. */
export function NodePanel({ node, graph, onClose, onSelect, onExpand, expanding, note }: Props) {
  const { requestComposer } = useWorkspace()
  const [copied, setCopied] = useState<{ id: string; text: string } | null>(null)
  const groups = connections(graph, node.id)
  const count = groups.reduce((n, g) => n + g.nodes.length, 0)

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(new URL(nodeHref(node.id), location.origin).href)
      setCopied({ id: node.id, text: 'Link copied.' })
    } catch {
      setCopied({ id: node.id, text: 'The browser did not allow copying. Open the node card and copy its address.' })
    }
  }

  return (
    <aside aria-label="Selected node" className="space-y-3 px-4 py-3">
      <div className="flex items-center gap-2 text-[13px] text-muted-foreground">
        <span className="flex-1">{kindName(node.kind)} in {suiteLabel(node.suite)}{node.stop ? `, stop ${node.stop} on a route picked by a Talent Angels rule` : ''}</span>
        <Button variant="ghost" size="icon-sm" aria-label="Close details" onClick={onClose}><X aria-hidden /></Button>
      </div>
      <div>
        <h2 className="font-serif text-[21px] font-semibold leading-tight">{node.label}</h2>
        <p className="text-[13px] tabular-nums text-muted-foreground">{count} of {linkCount(graph.edges.length)}</p>
      </div>
      <div className="flex flex-wrap items-center gap-x-1 gap-y-1">
        {onExpand && (
          <Button size="sm" onClick={onExpand} disabled={expanding}>
            {expanding && <Loader2 className="animate-spin" aria-hidden />} Expand from here
          </Button>
        )}
        <Button size="sm" variant="ghost" onClick={() => requestComposer(`path from ${node.label} to `)}>Path from here</Button>
        <Button size="sm" variant="ghost" onClick={() => requestComposer(`/successors ${node.id}`, true)}>What comes next</Button>
        <Button size="sm" variant="ghost" onClick={() => requestComposer(`/predecessors ${node.id}`, true)}>What comes before</Button>
        <Button size="sm" variant="ghost" onClick={() => requestComposer(`tell me about ${node.label}`, false, { nodeId: node.id, label: node.label })}>Ask about this</Button>
        <Button size="sm" variant="ghost" onClick={() => void copyLink()}>Copy link</Button>
        <NodeLink id={node.id} label={node.label} className="inline-flex h-7 items-center rounded-md px-1.5 text-[0.8rem] font-medium underline underline-offset-2 hover:bg-muted">
          Open node card
        </NodeLink>
      </div>
      {(note || copied?.id === node.id) && <p role="status" className="text-[13px] text-muted-foreground">{copied?.id === node.id ? copied.text : note}</p>}
      {groups.map((g) => (
        <section key={g.heading}>
          <h3 className="text-xs text-muted-foreground">{g.heading} ({g.nodes.length})</h3>
          <ul>
            {g.nodes.map((n) => (
              <li key={n.id}>
                <button type="button" onClick={() => onSelect(n.id)} className="-mx-1.5 flex w-[calc(100%+0.75rem)] items-center gap-2 rounded px-1.5 py-0.5 text-left font-serif text-[15px] hover:bg-muted">
                  <KindDot kind={n.kind} />
                  {n.label}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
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
