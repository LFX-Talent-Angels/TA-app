import { ExternalLink, GitFork, History, MessageSquarePlus, Route, Waypoints } from 'lucide-react'
import { NodeLink } from '@/components/node-link'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useWorkspace } from '@/components/workspace'
import type { MapEdge, MapResponse, NodeRef } from '@/api/types'
import { formatFacts } from '@/lib/facts'
import { suiteLabel } from '@/lib/suites'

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
                  <NodeLink id={other} label={n?.label} className="-mx-1 inline-flex items-baseline gap-1.5 rounded px-1 text-sm hover:bg-muted">
                    <span>{n?.label ?? other}</span>
                    {n && <span className="text-xs text-muted-foreground">{n.kind} {'·'} {suiteLabel(n.suite)}</span>}
                  </NodeLink>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </div>
  )
}

interface Props {
  node: NodeRef
  cite?: string
  map: MapResponse | undefined
  /** `page`: a full node page, with a level-1 heading and in-chat action buttons that prefill the
   *  composer (the old /node behaviour). `panel`: a smaller card for the canvas, with a level-2
   *  heading and no in-chat buttons (the canvas already shows those capabilities as tabs). */
  variant?: 'page' | 'panel'
}

/** The published-facts card for one node: identity, description, facts, and its direct links. */
export function NodeCard({ node, cite, map, variant = 'page' }: Props) {
  const { requestComposer } = useWorkspace()
  const facts = formatFacts(node.facts, node.suite)
  const link = isUrl(node.source_id) ? node.source_id : cite && isUrl(cite) ? cite : null
  const Heading = variant === 'page' ? 'h1' : 'h2'
  return (
    <article className="space-y-8">
      <header>
        <p className="text-[13px] text-muted-foreground">{node.kind} in {suiteLabel(node.suite)}</p>
        <Heading className={variant === 'page' ? 'mt-1 text-balance font-serif text-[28px] font-semibold leading-tight' : 'mt-1 text-balance font-serif text-[21px] font-semibold leading-tight'}>{node.pref_label}</Heading>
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
        {variant === 'page' && (
          <div className="mt-4 flex flex-wrap gap-2">
            <Button asChild size="sm"><a href={`/?q=${encodeURIComponent(`/map ${node.id}`)}`}><Waypoints aria-hidden /> Map in chat</a></Button>
            <Button asChild size="sm" variant="outline"><a href={`/?q=${encodeURIComponent(`/successors ${node.id}`)}`}><GitFork aria-hidden /> What comes next</a></Button>
            <Button asChild size="sm" variant="outline"><a href={`/?q=${encodeURIComponent(`/predecessors ${node.id}`)}`}><History aria-hidden /> What comes before</a></Button>
            <Button asChild size="sm" variant="outline"><a href={`/?q=${encodeURIComponent(`path from ${node.id} to `)}`}><Route aria-hidden /> Path from here</a></Button>
          </div>
        )}
        {variant === 'panel' && (
          <div className="mt-4 flex flex-wrap gap-2">
            <Button size="sm" onClick={() => requestComposer(`/map ${node.id}`, true)}><Waypoints aria-hidden /> Map in chat</Button>
            <Button size="sm" variant="outline" onClick={() => requestComposer(`/successors ${node.id}`, true)}><GitFork aria-hidden /> What comes next</Button>
            <Button size="sm" variant="outline" onClick={() => requestComposer(`/predecessors ${node.id}`, true)}><History aria-hidden /> What comes before</Button>
            <Button size="sm" variant="outline" onClick={() => requestComposer(`path from ${node.id} to `)}><Route aria-hidden /> Path from here</Button>
            <Button size="sm" variant="outline" onClick={() => requestComposer(`tell me about ${node.pref_label}`, false, { nodeId: node.id, label: node.pref_label })}><MessageSquarePlus aria-hidden /> Ask about this</Button>
          </div>
        )}
      </header>

      {node.description && (
        <section aria-label="Description">
          <h3 className="text-[15px] font-semibold">Description</h3>
          <p className="mt-1 max-w-[68ch] text-pretty font-serif text-base leading-[1.55]">{node.description}</p>
          <p className="mt-1 text-xs text-muted-foreground">Official text from {suiteLabel(node.source)}.</p>
        </section>
      )}

      {node.alt_labels.length > 0 && (
        <section aria-label="Also called">
          <h3 className="text-[15px] font-semibold">Also called</h3>
          <ul className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1">
            {node.alt_labels.map((a) => <li key={a}><Badge variant="outline">{a}</Badge></li>)}
          </ul>
        </section>
      )}

      {facts.length > 0 && (
        <section aria-label="Published facts">
          <h3 className="text-[15px] font-semibold">Published facts</h3>
          <dl className="mt-2 divide-y border-y">
            {facts.map((f) => (
              <div key={f.label} className="flex flex-wrap items-baseline justify-between gap-x-4 py-2">
                <dt className="text-sm text-muted-foreground">{f.label}</dt>
                <dd className="text-sm"><span className="font-medium">{f.value}</span> <span className="text-muted-foreground">({f.source})</span></dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      <section aria-label="Direct links">
        <h3 className="text-[15px] font-semibold">Direct links</h3>
        <div className="mt-2">
          {map ? <Neighbours id={node.id} map={map} /> : <p role="status" className="text-sm text-muted-foreground">Loading links{'…'}</p>}
        </div>
      </section>
    </article>
  )
}
