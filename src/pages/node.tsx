import { Link, useParams } from 'react-router'
import { ExternalLink, GitFork, Route, Waypoints } from 'lucide-react'
import { api } from '@/api/client'
import type { MapEdge, MapResponse, NodeRef } from '@/api/types'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useAsync } from '@/hooks/use-async'
import { formatFacts } from '@/lib/facts'
import { nodeHref, suiteLabel } from '@/lib/suites'

const isUrl = (s: string) => /^https?:\/\//.test(s)

function Neighbours({ id, map }: { id: string; map: MapResponse }) {
  const label = new Map(map.nodes.map((n) => [n.id, n]))
  const touching = map.edges.filter((e) => e.from_id === id || e.to_id === id)
  const groups = new Map<string, { edge: MapEdge; other: string }[]>()
  for (const e of touching) {
    const k = `${e.relation} · ${e.strength}`
    groups.set(k, [...(groups.get(k) ?? []), { edge: e, other: e.from_id === id ? e.to_id : e.from_id }])
  }
  if (touching.length === 0) return <p className="text-sm text-muted-foreground">No direct links found in the map for this node.</p>
  return (
    <div className="space-y-4">
      {[...groups].map(([heading, items]) => (
        <section key={heading} aria-label={heading}>
          <h3 className="text-sm font-semibold">{heading} <span className="font-normal text-muted-foreground">({items.length})</span></h3>
          <ul className="mt-1.5 flex flex-wrap gap-1.5">
            {items.map(({ other }) => {
              const n = label.get(other)
              return (
                <li key={other}>
                  <Link to={nodeHref(other)} className="inline-flex items-baseline gap-1.5 rounded-full border bg-card px-3 py-1 text-sm hover:border-primary hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring">
                    <span>{n?.label ?? other}</span>
                    {n && <span className="text-xs text-muted-foreground">{n.kind} {'·'} {suiteLabel(n.suite)}</span>}
                  </Link>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </div>
  )
}

function Card({ node, cite, map }: { node: NodeRef; cite?: string; map: MapResponse | undefined }) {
  const facts = formatFacts(node.facts, node.suite)
  const link = isUrl(node.source_id) ? node.source_id : cite && isUrl(cite) ? cite : null
  return (
    <article className="space-y-8">
      <header>
        <div className="flex flex-wrap items-center gap-2">
          <Badge>{node.kind}</Badge>
          <Badge variant="secondary">{suiteLabel(node.suite)}</Badge>
        </div>
        <h1 className="mt-2 text-balance text-3xl font-semibold">{node.pref_label}</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Source: {suiteLabel(node.source)}, id{' '}
          {link ? (
            <a href={link} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 underline underline-offset-2">
              {node.source_id} <ExternalLink className="size-3" aria-hidden />
            </a>
          ) : (
            node.source_id
          )}
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button asChild size="sm"><Link to={`/?q=${encodeURIComponent(`/map ${node.id}`)}`}><Waypoints aria-hidden /> Map in chat</Link></Button>
          <Button asChild size="sm" variant="outline"><Link to={`/?q=${encodeURIComponent(`/successors ${node.id}`)}`}><GitFork aria-hidden /> What comes next</Link></Button>
          <Button asChild size="sm" variant="outline"><Link to={`/?q=${encodeURIComponent(`path from ${node.id} to `)}`}><Route aria-hidden /> Path from here</Link></Button>
        </div>
      </header>

      {node.description && (
        <section aria-label="Description">
          <h2 className="text-lg font-semibold">Description</h2>
          <p className="mt-1 max-w-prose text-pretty leading-relaxed">{node.description}</p>
          <p className="mt-1 text-xs text-muted-foreground">Official text from {suiteLabel(node.source)}.</p>
        </section>
      )}

      {node.alt_labels.length > 0 && (
        <section aria-label="Also called">
          <h2 className="text-lg font-semibold">Also called</h2>
          <ul className="mt-1.5 flex flex-wrap gap-1.5">
            {node.alt_labels.map((a) => <li key={a}><Badge variant="outline">{a}</Badge></li>)}
          </ul>
        </section>
      )}

      {facts.length > 0 && (
        <section aria-label="Published facts">
          <h2 className="text-lg font-semibold">Published facts</h2>
          <dl className="mt-2 divide-y rounded-lg border bg-card">
            {facts.map((f) => (
              <div key={f.label} className="flex flex-wrap items-baseline justify-between gap-x-4 px-4 py-2.5">
                <dt className="text-sm text-muted-foreground">{f.label}</dt>
                <dd className="text-sm"><span className="font-medium">{f.value}</span> <span className="text-muted-foreground">({f.source})</span></dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      <section aria-label="Direct links">
        <h2 className="text-lg font-semibold">Direct links</h2>
        <div className="mt-2">
          {map ? <Neighbours id={node.id} map={map} /> : <p role="status" className="text-sm text-muted-foreground">Loading links{'…'}</p>}
        </div>
      </section>
    </article>
  )
}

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
      <Card node={node} cite={map.nodes.find((n) => n.id === id)?.cite} map={map} />
    </div>
  )
}
