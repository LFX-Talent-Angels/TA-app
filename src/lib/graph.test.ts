import { describe, expect, it } from 'vitest'
import map from '../fixtures/map.json'
import route from '../fixtures/map-route.json'
import successors from '../fixtures/successors.json'
import type { MapResponse, SuccessorsResponse } from '@/api/types'
import { fromMap, fromSuccessors, mergeGraph, type Graph } from './graph'

const n = (id: string) => ({ id, label: id, kind: 'Skill', suite: 'esco', level: 0 })
const e = (source: string, target: string) => ({ id: `${source}>${target}>related`, source, target, label: 'related' })

describe('mergeGraph', () => {
  const cur: Graph = { nodes: [n('a'), n('b')], edges: [e('a', 'b')] }
  it('skips ids already on screen', () => {
    const r = mergeGraph(cur, { nodes: [n('b'), n('c')], edges: [e('a', 'b'), e('b', 'c')] })
    expect(r.nodes.map((x) => x.id)).toEqual(['a', 'b', 'c'])
    expect(r.edges).toHaveLength(2)
    expect(r.added).toBe(1)
  })
  it('drops edges whose ends are missing', () => {
    expect(mergeGraph(cur, { nodes: [], edges: [e('a', 'zzz')] }).edges).toHaveLength(1)
  })
  it('is a no-op when nothing is new', () => {
    expect(mergeGraph(cur, cur).added).toBe(0)
  })
})

describe('fromMap / fromSuccessors', () => {
  it('turns the recorded map into unique nodes and valid edges, marking the start', () => {
    const g = fromMap(map as unknown as MapResponse)
    expect(g.nodes).toHaveLength(21)
    expect(new Set(g.nodes.map((x) => x.id)).size).toBe(21)
    expect(g.edges.every((x) => g.nodes.some((y) => y.id === x.source) && g.nodes.some((y) => y.id === x.target))).toBe(true)
    expect(g.nodes.filter((x) => x.isStart)).toHaveLength(1)
  })
  it('marks route stops and route edges', () => {
    const g = fromMap(route as unknown as MapResponse)
    expect(g.nodes.filter((x) => x.stop).map((x) => x.stop).sort()).toEqual([1, 2, 3])
    expect(g.edges.filter((x) => x.onRoute).length).toBeGreaterThanOrEqual(2)
  })
  it('keeps stated and policy kinds as labels', () => {
    const g = fromSuccessors(successors as unknown as SuccessorsResponse)
    expect(new Set(g.edges.map((x) => x.label))).toEqual(new Set(['stated', 'policy']))
  })
})
