import { useMemo, useState } from 'react'
import type { SuccessorsResponse } from '@/api/types'
import { CanvasScope } from '@/components/node-link'
import { GraphList } from '@/components/graph-list'
import { GraphView } from '@/components/graph-view'
import { KindLegend } from '@/components/kind-legend'
import { NodePanel } from '@/components/node-panel'
import { SuiteStatus } from '@/components/suite-status'
import { Button } from '@/components/ui/button'
import { useWorkspace } from '@/components/workspace'
import type { Artifact } from '@/lib/artifacts'
import { fromSuccessors } from '@/lib/graph'

function Legend() {
  return (
    <section aria-label="Legend" className="space-y-2 rounded-lg border bg-card p-3 text-sm">
      <h3 className="font-semibold">How to read the tree</h3>
      <p className="flex items-start gap-3">
        <svg width="32" height="10" aria-hidden className="mt-1.5 shrink-0"><line x1="0" y1="5" x2="32" y2="5" stroke="currentColor" strokeWidth="2.2" /></svg>
        <span><strong>Stated.</strong> The taxonomy itself says this skill leads to that one.</span>
      </p>
      <p className="flex items-start gap-3">
        <svg width="32" height="10" aria-hidden className="mt-1.5 shrink-0"><line x1="0" y1="5" x2="32" y2="5" stroke="currentColor" strokeWidth="2.2" strokeDasharray="1 4" strokeLinecap="round" /></svg>
        <span><strong>Policy.</strong> Talent Angels&rsquo; own rule, not a taxonomy statement.</span>
      </p>
    </section>
  )
}

/**
 * A successors artifact: the canvas form of the old /next page. New runs (a different skill, or
 * "show what follows this") go back through chat, so the tab is replaced by server truth, not
 * patched locally: `requestComposer` fills and sends a fresh `/successors` turn.
 */
export function SuccessorsPanel({ artifact }: { artifact: Artifact }) {
  const res = artifact.output as SuccessorsResponse | null
  const [selected, setSelected] = useState<string | null>(null)
  const { requestComposer } = useWorkspace()
  const graph = useMemo(() => (res ? fromSuccessors(res) : { nodes: [], edges: [] }), [res])
  const node = graph.nodes.find((n) => n.id === selected) ?? null

  if (!res) return <p className="text-sm text-muted-foreground">No data for this tab yet.</p>

  return (
    <CanvasScope>
      <div className="space-y-4">
        <Legend />
        <div className="grid gap-4 @2xl:grid-cols-[1fr_18rem]">
          {graph.nodes.length > 0 ? (
            <GraphView
              nodes={graph.nodes}
              edges={graph.edges}
              layout="breadthfirst"
              selectedId={selected}
              onSelect={setSelected}
              label={`Tree of ${graph.nodes.length} skills and ${graph.edges.length} links. A list view follows.`}
            />
          ) : (
            <p className="text-muted-foreground">No taxonomy gave an order for this skill, so there is nothing to draw.</p>
          )}
          <div className="space-y-3">
            {node ? (
              <NodePanel node={node} onAsk={(n) => requestComposer(`tell me about ${n.label}`, false, { nodeId: n.id, label: n.label })}>
                {!node.isStart && (
                  <Button size="sm" variant="outline" onClick={() => requestComposer(`/successors ${node.id}`, true)}>
                    Show what follows this
                  </Button>
                )}
              </NodePanel>
            ) : (
              <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">Select a skill to see its details.</p>
            )}
          </div>
        </div>
        <KindLegend kinds={[...new Set(graph.nodes.map((n) => n.kind))]} />
        <GraphList graph={graph} selectedId={selected} onSelect={setSelected} />
        <SuiteStatus
          suites={res.suites}
          onPick={(_s, c) => requestComposer(`/successors ${c.id}`, true)}
          noDataText="this taxonomy has no order data for skills, so nothing is shown."
        />
        <p className="text-xs text-muted-foreground">{res.meaning}</p>
      </div>
    </CanvasScope>
  )
}
