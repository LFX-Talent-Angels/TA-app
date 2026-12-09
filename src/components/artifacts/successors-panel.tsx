import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import type { SuccessorsResponse } from '@/api/types'
import { ExportMenu } from '@/components/export-menu'
import { FlowView } from '@/components/flow-view'
import { GraphList } from '@/components/graph-list'
import { CanvasScope } from '@/components/node-link'
import { NodePanel } from '@/components/node-panel'
import { WalkForm } from '@/components/scope-control'
import { SuiteStatus } from '@/components/suite-status'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useWorkspace } from '@/components/workspace'
import { walkLabel, type Artifact } from '@/lib/artifacts'
import { flowItems, saveFile, toJson, walkCsv, walkMarkdown } from '@/lib/export'
import { statedOnly, walkFlow } from '@/lib/flow-layout'
import { fromSuccessors } from '@/lib/graph'
import { orderNote, RULE } from '@/lib/reasons'
import { suitesParam } from '@/lib/scope'
import { suiteLabel } from '@/lib/suites'
import { cn } from '@/lib/utils'

/**
 * What comes next after a skill, or (`before`) what comes before it, as a flow per taxonomy that
 * has an order. A new run goes back through chat, so the tab is replaced by server truth, not
 * patched locally.
 */
export function SuccessorsPanel({ artifact, direction }: { artifact: Artifact; direction: 'after' | 'before' }) {
  const res = artifact.output as SuccessorsResponse | null
  const [selected, setSelected] = useState<string | null>(null)
  const [scopeOpen, setScopeOpen] = useState(false)
  const [withRule, setWithRule] = useState(true)
  const stage = useRef<HTMLDivElement>(null)
  const { requestComposer } = useWorkspace()
  const graph = useMemo(() => (res ? fromSuccessors(res) : { nodes: [], edges: [] }), [res])
  const node = graph.nodes.find((n) => n.id === selected) ?? null
  const before = direction === 'before'
  const command = before ? '/predecessors' : '/successors'
  const flowNode = (id: string) => stage.current?.querySelector<SVGGElement>(`[data-node="${CSS.escape(id)}"]`)

  // The details panel takes room from the flow: keep the selected node in sight.
  useEffect(() => {
    if (selected) requestAnimationFrame(() => flowNode(selected)?.scrollIntoView({ block: 'nearest', inline: 'nearest' }))
  }, [selected])

  if (!res) return <p className="text-sm text-muted-foreground">No data for this tab yet.</p>

  const ok = Object.entries(res.suites).filter(([, s]) => s.status === 'ok')
  const drawn = ok.filter(([, s]) => (s.edges?.length ?? 0) > 0)
  const skill = walkLabel(res as unknown as Record<string, unknown>)

  function close() {
    const id = selected
    setSelected(null)
    if (id) requestAnimationFrame(() => flowNode(id)?.focus())
  }

  function keys(e: KeyboardEvent) {
    if (e.key !== 'Escape' || !node || e.defaultPrevented) return
    e.preventDefault() // or the chat takes Esc as "stop"
    close()
  }

  function rerun(depth: number, breadth: number) {
    setScopeOpen(false)
    // `x` is what was asked (a node id when it was asked by id): the same question, same tab.
    const only = suitesParam(Object.entries(res!.suites).filter(([, s]) => s.status !== 'not_searched').map(([k]) => k))
    requestComposer(`${command} ${res!.x} --depth ${depth} --breadth ${breadth}${only ? ` --suites ${only.join(',')}` : ''}`, true)
  }

  return (
    <CanvasScope>
      <ExportMenu
        items={() => [
          ...flowItems(stage.current, artifact.title, drawn.map(([k]) => k)),
          { label: 'Markdown', run: () => saveFile(artifact.title, 'md', walkMarkdown(artifact.title, res)) },
          { label: 'CSV (one row per link)', run: () => saveFile(artifact.title, 'csv', walkCsv(res)) },
          { label: 'JSON', run: () => saveFile(artifact.title, 'json', toJson(res)) },
        ]}
      />
      <div ref={stage} onKeyDown={keys} className="relative -m-5 h-[calc(100svh-3rem)] overflow-hidden">
        <div className={cn('absolute inset-0 overflow-auto p-5', node && 'right-72')}>
          <div className="space-y-6">
            <header>
              <h2 className="font-serif text-[21px] font-semibold leading-tight">{skill}</h2>
              <p className="text-[13px] text-muted-foreground">
                {before ? 'What comes before it, earliest on the left' : 'What comes after it'}, up to {res.depth} {res.depth === 1 ? 'step' : 'steps'}.{' '}
                <Popover open={scopeOpen} onOpenChange={setScopeOpen}>
                  <PopoverTrigger className="rounded px-1 text-foreground hover:bg-muted aria-expanded:bg-muted">Scope</PopoverTrigger>
                  <PopoverContent><WalkForm label={before ? 'Re-run what comes before' : 'Re-run what comes next'} depth={res.depth} breadth={res.breadth} onRun={rerun} /></PopoverContent>
                </Popover>
              </p>
              <label className="mt-1 flex w-fit items-center gap-1.5 text-[13px] text-muted-foreground">
                <input type="checkbox" className="size-3.5 accent-foreground" checked={withRule} onChange={(e) => { setWithRule(e.target.checked); setSelected(null) }} /> Show Talent Angels rule
              </label>
            </header>
            {drawn.map(([suite, s]) => {
              const walk = withRule ? { nodes: s.nodes ?? [], edges: s.edges ?? [] } : statedOnly(s.nodes ?? [], s.edges ?? [])
              return (
                <section key={`${suite}|${res.depth}|${res.breadth}|${withRule}`} aria-label={suiteLabel(suite)} className="space-y-2">
                  {drawn.length > 1 && <h3 className="text-[13px] font-semibold">{suiteLabel(suite)}</h3>}
                  {walk.edges.length === 0 ? (
                    <p className="text-sm text-muted-foreground">{suiteLabel(suite)} states no order here; every link was the {RULE}.</p>
                  ) : (
                    <FlowView
                      {...walkFlow(walk.nodes, walk.edges, before)}
                      label={`${before ? 'What comes before' : 'What comes next after'} ${skill} in ${suiteLabel(suite)}`}
                      suite={suite}
                      selectedId={selected}
                      onSelect={setSelected}
                    />
                  )}
                </section>
              )
            })}
            {drawn.length === 0 && (
              <p className="text-muted-foreground">
                {ok.length
                  ? `${ok.map(([k]) => suiteLabel(k)).join(', ')} has nothing ${before ? 'before' : 'after'} this skill.`
                  : 'No taxonomy gave an order for this skill, so there is nothing to draw.'}
              </p>
            )}
            <SuiteStatus
              suites={res.suites}
              onPick={(_s, c) => requestComposer(`${command} ${c.id}`, true)}
              onChangeScope={() => setScopeOpen(true)}
            />
            {graph.edges.length > 0 && <GraphList graph={graph} selectedId={selected} onSelect={setSelected} />}
            <p className="text-xs text-muted-foreground">{orderNote(res.policy)} Solid links are stated by the taxonomy; dashed ones are the {RULE}.</p>
          </div>
        </div>
        {node && (
          <div className="details-in absolute inset-y-0 right-0 w-72 overflow-y-auto border-l bg-background">
            <NodePanel node={node} graph={graph} onClose={close} onSelect={setSelected} />
          </div>
        )}
      </div>
    </CanvasScope>
  )
}
