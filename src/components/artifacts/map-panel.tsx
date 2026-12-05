import { useMemo, useRef, useState, type FormEvent } from 'react'
import { api } from '@/api/client'
import type { MapResponse } from '@/api/types'
import { ExportMenu } from '@/components/export-menu'
import type { Graph3DHandle } from '@/components/graph-3d'
import { CanvasScope } from '@/components/node-link'
import { ScopeControl } from '@/components/scope-control'
import { Stage3D } from '@/components/stage-3d'
import { SuiteStatus } from '@/components/suite-status'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import type { Artifact } from '@/lib/artifacts'
import { artifacts } from '@/lib/artifacts'
import { graphPng, mapCsv, saveFile, toJson } from '@/lib/export'
import { fromMap, mergeGraph, type Graph } from '@/lib/graph'
import { suitesParam, useScope } from '@/lib/scope'
import { suiteLabel } from '@/lib/suites'
import { useWorkspace } from '@/components/workspace'

const EMPTY: Graph = { nodes: [], edges: [] }

function Rerun({ map, onRun }: { map: MapResponse; onRun: () => void }) {
  const { requestComposer } = useWorkspace()
  const scope = useScope()
  const [depth, setDepth] = useState(String(map.depth ?? 2))
  const [breadth, setBreadth] = useState(String(map.breadth ?? 4))
  const [suites, setSuites] = useState(scope)

  function run(e: FormEvent) {
    e.preventDefault()
    const [from, to] = map.query.split(' -> ')
    const only = suitesParam(suites)
    const flags = `--depth ${depth} --breadth ${breadth}${only ? ` --suites ${only.join(',')}` : ''}`
    requestComposer(to ? `/map --route ${from} | ${to} ${flags}` : `/map ${from} ${flags}`, true)
    onRun()
  }

  return (
    <form onSubmit={run} aria-label="Re-run map" className="space-y-3">
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col text-xs text-muted-foreground">Depth<Input type="number" min={1} max={4} required value={depth} onChange={(e) => setDepth(e.target.value)} className="mt-1 h-8 w-20" /></label>
        <label className="flex flex-col text-xs text-muted-foreground">Breadth<Input type="number" min={1} max={10} required value={breadth} onChange={(e) => setBreadth(e.target.value)} className="mt-1 h-8 w-20" /></label>
      </div>
      <ScopeControl value={suites} onChange={setSuites} />
      <Button type="submit" size="sm">Re-run</Button>
    </form>
  )
}

/**
 * A map artifact: the canvas form of the old /map page. `output` is the MapResponse the turn
 * that opened this tab produced; "Expand" fetches one more hop from the API directly (it does
 * not need a new chat turn) and appends the result with `artifacts.addExpansion`.
 */
export function MapPanel({ artifact }: { artifact: Artifact }) {
  const map = artifact.output as MapResponse | null
  const [selected, setSelected] = useState<string | null>(null)
  const [expanding, setExpanding] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const { requestComposer } = useWorkspace()
  const [scopeOpen, setScopeOpen] = useState(false)
  const scopeRef = useRef<HTMLButtonElement>(null)
  const drawing = useRef<Graph3DHandle>(null)

  const graph = useMemo(() => {
    const base = map ? fromMap(map) : EMPTY
    return artifact.expansions.reduce((g, batch) => mergeGraph(g, batch as unknown as Graph), base)
  }, [map, artifact.expansions])

  async function expand(id: string, level: number) {
    setExpanding(id)
    setNote(null)
    try {
      const r = await api.map({ start: id, depth: 1, breadth: map?.breadth })
      const incoming = fromMap(r, { expansion: true, levelOffset: level })
      const merged = mergeGraph(graph, incoming)
      artifacts.addExpansion(artifact.id, incoming as unknown as Record<string, unknown>)
      const links = merged.edges.length - graph.edges.length
      setNote(merged.added || links ? `Added ${merged.added} nodes and ${links} links.` : 'Nothing new to add: those links are already on screen.')
    } catch (e) {
      setNote(`${e instanceof Error ? e.message : 'Could not expand this node.'} Try Expand again.`)
    } finally {
      setExpanding(null)
    }
  }

  if (!map) return <p className="text-sm text-muted-foreground">No map data for this tab yet.</p>

  const start = map.nodes.find((n) => n.id === map.query)?.label ?? map.query
  // A re-run is a new map: it assembles again.
  const run = `${artifact.turnId}|${map.query}|${map.depth}|${map.breadth}|${map.nodes.length}`
  // Only the taxonomies that put a node on screen; the searched ones are listed under the graph.
  const from = [...new Set(graph.nodes.map((n) => n.suite))].map(suiteLabel).join(', ')

  const head = (
    <>
      <h2 className="font-serif text-[21px] font-semibold leading-tight">{start}</h2>
      <p data-testid="graph-counts" className="text-[13px] text-muted-foreground">
        {graph.nodes.length} nodes, {graph.edges.length} links{from ? ` from ${from}` : ''}, {map.depth} {map.depth === 1 ? 'step' : 'steps'} out.
        {map.nodes.some((n) => n.on_route) ? ' The route is highlighted and its stops are numbered.' : ''}{' '}
        <Popover open={scopeOpen} onOpenChange={setScopeOpen}>
          <PopoverTrigger ref={scopeRef} className="rounded px-1 text-foreground hover:bg-muted aria-expanded:bg-muted">Scope</PopoverTrigger>
          <PopoverContent><Rerun map={map} onRun={() => setScopeOpen(false)} /></PopoverContent>
        </Popover>
      </p>
    </>
  )

  return (
    <CanvasScope>
      <ExportMenu
        items={() => [
          graphPng(drawing, artifact.title, graph.nodes.map((n) => n.suite)),
          { label: 'CSV (one row per link)', run: () => saveFile(artifact.title, 'csv', mapCsv(graph)) },
          { label: 'JSON', run: () => saveFile(artifact.title, 'json', toJson(map)) },
        ]}
      />
      <div className="space-y-4">
        {graph.nodes.length > 0 ? (
          <Stage3D
            key={run}
            memo={`${artifact.id}|${run}`}
            graph={graph}
            mode="map"
            selectedId={selected}
            onSelect={(id) => {
              setSelected(id)
              setNote(null)
            }}
            head={head}
            onExpand={(n) => void expand(n.id, n.level)}
            expanding={expanding !== null}
            note={note}
            graphRef={drawing}
          />
        ) : (
          <div className="space-y-2">
            {head}
            <p className="text-muted-foreground">Nothing to draw for this start.</p>
          </div>
        )}
        <SuiteStatus
          suites={map.suites}
          onPick={(_suite, c, side) => {
            const [from, to] = map.query.split(' -> ')
            const text = !to ? `/map ${c.label}` : side === 'to' || side === 'target' ? `/map --route ${from} | ${c.label}` : `/map --route ${c.label} | ${to}`
            requestComposer(text, true)
          }}
          onChangeScope={() => {
            scopeRef.current?.scrollIntoView({ block: 'nearest' })
            setScopeOpen(true)
          }}
        />
        {map.warnings.length > 0 && <p className="text-xs text-muted-foreground">{map.warnings.join('; ')}</p>}
        <p className="text-xs text-muted-foreground">{map.meaning}</p>
      </div>
    </CanvasScope>
  )
}
