import { useMemo, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router'
import { Loader2 } from 'lucide-react'
import { api } from '@/api/client'
import { KindLegend } from '@/components/kind-legend'
import { GraphList } from '@/components/graph-list'
import { GraphView } from '@/components/graph-view'
import { NodePanel } from '@/components/node-panel'
import { ScopeControl } from '@/components/scope-control'
import { SuiteStatus } from '@/components/suite-status'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useAsync } from '@/hooks/use-async'
import { suitesParam, useScope } from '@/lib/scope'
import { fromSuccessors } from '@/lib/graph'

interface Query { skill: string; depth: number; suites: string[] }

function NextForm({ q, onRun }: { q: Query; onRun: (q: Query) => void }) {
  const [v, setV] = useState(q)
  return (
    <form onSubmit={(e: FormEvent) => { e.preventDefault(); if (v.skill.trim()) onRun(v) }} className="space-y-4 rounded-lg border bg-card p-4">
      <div className="grid gap-3 md:grid-cols-[1fr_10rem]">
        <div>
          <label htmlFor="next-skill" className="text-sm font-medium">Skill</label>
          <Input id="next-skill" value={v.skill} onChange={(e) => setV({ ...v, skill: e.target.value })} placeholder="a skill, or a node id…" autoComplete="off" />
        </div>
        <div>
          <label htmlFor="next-depth" className="text-sm font-medium">Depth (1 to 4)</label>
          <Input id="next-depth" type="number" min={1} max={4} value={v.depth} onChange={(e) => setV({ ...v, depth: Math.min(4, Math.max(1, Number(e.target.value) || 2)) })} />
        </div>
      </div>
      <ScopeControl value={v.suites} onChange={(suites) => setV({ ...v, suites })} />
      <Button type="submit" disabled={!v.skill.trim()}>Show what comes next</Button>
    </form>
  )
}

function Legend() {
  return (
    <section aria-label="Legend" className="space-y-2 rounded-lg border bg-card p-4 text-sm">
      <h2 className="font-semibold">How to read the tree</h2>
      <p className="flex items-start gap-3">
        <svg width="40" height="10" aria-hidden className="mt-1.5 shrink-0"><line x1="0" y1="5" x2="40" y2="5" stroke="currentColor" strokeWidth="2.2" /></svg>
        <span><strong>Stated.</strong> The taxonomy itself says this skill leads to that one.</span>
      </p>
      <p className="flex items-start gap-3">
        <svg width="40" height="10" aria-hidden className="mt-1.5 shrink-0"><line x1="0" y1="5" x2="40" y2="5" stroke="currentColor" strokeWidth="2.2" strokeDasharray="1 4" strokeLinecap="round" /></svg>
        <span><strong>Policy.</strong> Talent Angels&rsquo; own rule (learn-order-v1), not a taxonomy statement. It is shown so you can tell the two apart.</span>
      </p>
    </section>
  )
}

export function NextPage() {
  const [params, setParams] = useSearchParams()
  const scope = useScope()
  const q: Query = {
    skill: params.get('skill') ?? '',
    depth: Math.min(4, Math.max(1, Number(params.get('depth')) || 2)),
    suites: params.get('suites')?.split(',').filter(Boolean) ?? scope,
  }
  const req = q.skill ? { skill: q.skill, depth: q.depth, suites: suitesParam(q.suites) } : null
  const reqKey = JSON.stringify(req)
  const res = useAsync((s) => (req ? api.successors(req, s) : Promise.resolve(null)), reqKey)
  const [selected, setSelected] = useState<string | null>(null)
  const graph = useMemo(() => (res.data ? fromSuccessors(res.data) : { nodes: [], edges: [] }), [res.data])
  const node = graph.nodes.find((n) => n.id === selected) ?? null

  const go = (skill: string, depth = q.depth, suites = q.suites) => {
    const next = new URLSearchParams({ skill, depth: String(depth) })
    if (suitesParam(suites)) next.set('suites', suites.join(','))
    setSelected(null)
    setParams(next)
  }

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-3xl font-semibold">What comes next</h1>
        <p className="mt-2 max-w-2xl text-muted-foreground">Pick a skill and see what it leads to. This is evidence from the taxonomies, not a syllabus.</p>
      </header>
      <NextForm key={reqKey} q={q} onRun={(v) => go(v.skill.trim(), v.depth, v.suites)} />

      {res.loading && req && <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" aria-hidden /> Looking{'…'}</p>}
      {res.error && (
        <div role="alert" className="flex items-center gap-3 text-sm text-destructive">
          {res.error} <Button size="sm" variant="outline" onClick={res.retry}>Retry</Button>
        </div>
      )}

      {res.data && (
        <>
          <Legend />
          <div className="grid gap-4 lg:grid-cols-[1fr_18rem]">
            {graph.nodes.length > 0 ? (
              <GraphView
                key={reqKey}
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
                <NodePanel node={node}>
                  {!node.isStart && <Button size="sm" variant="outline" onClick={() => go(node.id)}>Show what follows this</Button>}
                </NodePanel>
              ) : (
                <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">Select a skill to see its details.</p>
              )}
            </div>
          </div>
          <KindLegend kinds={[...new Set(graph.nodes.map((n) => n.kind))]} />
          <GraphList graph={graph} selectedId={selected} onSelect={setSelected} />
          <SuiteStatus
            suites={res.data.suites}
            onPick={(_s, c) => go(c.id)}
            noDataText="this taxonomy has no order data for skills, so nothing is shown. Nothing is filled in."
          />
          <p className="text-xs text-muted-foreground">{res.data.meaning}</p>
        </>
      )}
    </div>
  )
}
