import { api } from '@/api/client'
import type { NodeRef } from '@/api/types'
import { ExportMenu } from '@/components/export-menu'
import { CanvasScope } from '@/components/node-link'
import { NodeCard } from '@/components/node-card'
import { Button } from '@/components/ui/button'
import { useAsync } from '@/hooks/use-async'
import type { Artifact } from '@/lib/artifacts'
import { saveFile, toJson } from '@/lib/export'
import { nodeHref } from '@/lib/suites'

/**
 * Locate takes a node id as an exact hit, so the card (with its facts) and the links load in
 * parallel. If locate finds nothing, a 1-hop map still gives a basic card. Same approach as the
 * old /node page; this is the canvas form of it.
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

/** A node artifact: a node card opened from within the canvas (a link in a map, a path, or a
 *  discover result), client-driven since no chat turn carries a bare node card. */
export function NodeCardPanel({ artifact }: { artifact: Artifact }) {
  const id = artifact.nodeId
  const res = useAsync((s) => loadNode(id, s), id)

  if (res.loading)
    return (
      <div role="status" aria-label="Loading node" className="space-y-3">
        {['h-6 w-24', 'h-8 w-2/3', 'h-4 w-full', 'h-32 w-full'].map((s) => <div key={s} className={`skeleton ${s}`} />)}
      </div>
    )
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
        <h2 className="text-xl font-semibold">Node not found</h2>
        <p className="text-muted-foreground">The API has no node with this id: {id}</p>
      </div>
    )
  return (
    <CanvasScope>
      <ExportMenu
        items={() => [
          { label: 'Copy link', done: 'Link copied.', run: () => navigator.clipboard.writeText(new URL(nodeHref(node.id), location.origin).href) },
          { label: 'JSON', run: () => saveFile(artifact.title, 'json', toJson({ node, map })) },
        ]}
      />
      <div className="space-y-4">
        {basic && <p role="note" className="border-l-2 border-foreground pl-3 text-sm">Only the basic record could be found for this node, so facts and description are not shown.</p>}
        <NodeCard node={node} cite={map.nodes.find((n) => n.id === id)?.cite} map={map} variant="panel" />
      </div>
    </CanvasScope>
  )
}
