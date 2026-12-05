import { useParams } from 'react-router'
import { api } from '@/api/client'
import type { MapResponse, NodeRef } from '@/api/types'
import { NodeCard } from '@/components/node-card'
import { Button } from '@/components/ui/button'
import { useAsync } from '@/hooks/use-async'

/**
 * Locate takes a node id as an exact hit, so the card (with its facts) and the links load in
 * parallel. If locate finds nothing, the map still gives a basic card.
 */
async function loadNode(id: string, signal: AbortSignal) {
  const [found, map] = await Promise.all([
    api.locate({ question: id, suite: id.split(':')[0] }, signal).catch(() => null),
    api.map({ start: id, depth: 1 }, signal),
  ])
  const full = found ? (found.results.length ? found.results : [found.result]).flatMap((x) => x.nodes).find((n) => n.id === id) : undefined
  const m = map.nodes.find((n) => n.id === id)
  if (full) return { map, node: full, basic: false }
  if (!m) return { map, node: null, basic: false }
  const basic: NodeRef = { id, suite: m.suite, source: m.suite, source_id: m.cite || id, kind: m.kind, pref_label: m.label, alt_labels: [], description: null, facts: {} }
  return { map, node: basic, basic: true }
}

export function NodePage() {
  const { id = '' } = useParams()
  const res = useAsync((s) => loadNode(id, s), id)

  if (res.loading) return <p role="status" className="text-muted-foreground">Loading node{'\u2026'}</p>
  if (res.error || !res.data)
    return (
      <div role="alert" className="space-y-3">
        <p>{res.error ?? 'Could not load this node.'}</p>
        <Button variant="outline" size="sm" onClick={res.retry}>Retry</Button>
      </div>
    )
  const { node, map, basic } = res.data
  if (!node)
    return (
      <div className="space-y-2">
        <h1 className="text-2xl font-semibold">Node not found</h1>
        <p className="text-muted-foreground">The API has no node with this id: {id}</p>
      </div>
    )
  return (
    <div className="space-y-4">
      {basic && <p role="note" className="rounded-md border border-beacon/60 bg-beacon/10 p-3 text-sm">Only the basic record could be found for this node, so facts and description are not shown.</p>}
      <NodeCard node={node} cite={map.nodes.find((n) => n.id === id)?.cite} map={map as MapResponse} variant="page" />
    </div>
  )
}
