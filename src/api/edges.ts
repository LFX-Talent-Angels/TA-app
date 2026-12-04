import type { EdgeRef, GraphEdge, MapEdge, SuccessorEdge } from './types'

/** Converts map/successors edges and contract EdgeRefs into one `{source, target, label}` shape. */
export function toGraphEdge(e: MapEdge | SuccessorEdge | EdgeRef): GraphEdge {
  if ('source_node_id' in e) return { source: e.source_node_id, target: e.target_node_id, label: e.type }
  return { source: e.from_id, target: e.to_id, label: 'relation' in e ? e.relation : e.kind }
}
