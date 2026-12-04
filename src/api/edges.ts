import type { EdgeRef, GraphEdge, MapEdge, SuccessorEdge } from './types'

/**
 * Converts map edges (`relation`), successors edges (`kind`) and contract EdgeRefs into one
 * `{source, target, label}` shape. Map edges keep their `strength`, successors edges their `reason`.
 */
export function toGraphEdge(e: MapEdge | SuccessorEdge | EdgeRef): GraphEdge {
  if ('source_node_id' in e) return { source: e.source_node_id, target: e.target_node_id, label: e.type }
  if ('relation' in e) return { source: e.from_id, target: e.to_id, label: e.relation, strength: e.strength }
  return { source: e.from_id, target: e.to_id, label: e.kind, reason: e.reason }
}
