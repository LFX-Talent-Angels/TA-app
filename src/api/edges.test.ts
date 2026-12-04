import { describe, expect, it } from 'vitest'
import { toGraphEdge } from './edges'

describe('toGraphEdge', () => {
  it('converts a map edge', () => {
    const e = { from_id: 'a', to_id: 'b', relation: 'related', graph_edge: 'RELATED_TO', strength: 'optional', suite: 'esco' }
    expect(toGraphEdge(e)).toEqual({ source: 'a', target: 'b', label: 'related', strength: 'optional' })
  })
  it('converts a successors edge (kind, not relation)', () => {
    const e = { from_id: 'a', to_id: 'b', kind: 'stated' as const, reason: 'esco:essential-for' }
    expect(toGraphEdge(e)).toEqual({ source: 'a', target: 'b', label: 'stated', reason: 'esco:essential-for' })
  })
  it('converts a contract EdgeRef', () => {
    const e = { type: 'HAS_SKILL', suite: 'esco', source_node_id: 'x', target_node_id: 'y', properties: {} }
    expect(toGraphEdge(e)).toEqual({ source: 'x', target: 'y', label: 'HAS_SKILL' })
  })
})
