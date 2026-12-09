import { describe, expect, it } from 'vitest'
import map from '../fixtures/map.json'
import disc from '../fixtures/disc-plain.json'
import type { DiscoverResponse, MapResponse } from '@/api/types'
import { fromDiscover, fromMap } from './graph'
import { anchorFor, connections, degrees, kindName, mergeExpansion, nodeRadius, pickLabels, ringRadius, ringsOf, type SimNode } from './graph-layout'

const sim = (id: string, extra: Partial<SimNode> = {}): SimNode => ({ id, label: id, kind: 'Skill', suite: 'esco', level: 0, ring: 0, ...extra })
const graph = fromMap(map as unknown as MapResponse)
const csharp = graph.nodes.find((n) => n.label === 'C#')!

describe('mergeExpansion', () => {
  it('leaves existing coordinates alone, pins them, and starts new nodes at the anchor', () => {
    const prev = [sim('a', { x: 1, y: 2, z: 3 }), sim('b', { x: 40, y: -5, z: 12 })]
    const next = [sim('b'), ...Array.from({ length: 12 }, (_, i) => sim(`n${i}`))]
    const out = mergeExpansion(prev, next, 'b')
    expect(out).toHaveLength(14)
    expect(out[0]).toBe(prev[0])
    expect(out.slice(0, 2).map((n) => [n.x, n.y, n.z, n.fx, n.fy, n.fz])).toEqual([[1, 2, 3, 1, 2, 3], [40, -5, 12, 40, -5, 12]])
    for (const n of out.slice(2)) {
      expect(Math.hypot(n.x! - 40, n.y! + 5, n.z! - 12)).toBeLessThanOrEqual(10)
      expect(n.fx).toBeUndefined()
    }
    expect(new Set(out.slice(2).map((n) => `${n.x},${n.y},${n.z}`)).size).toBe(12)
  })
  it('finds the node the new ones hang from', () => {
    const e = (source: string, target: string) => ({ id: source + target, source, target, label: 'related' })
    expect(anchorFor(new Set(['a', 'b']), [e('a', 'b'), e('b', 'x'), e('y', 'b'), e('a', 'x')])).toBe('b')
  })
})

describe('rings and sizes', () => {
  it('puts each map node one ring per step out', () => {
    const rings = ringsOf(graph.nodes, 'map')
    expect([0, 1, 2].map((r) => [...rings.values()].filter((v) => v === r).length)).toEqual([1, 4, 16])
    expect([ringRadius(0), ringRadius(0, 3), ringRadius(2)]).toEqual([0, 70 / 3, 140])
  })
  it('puts your market-list items outside their connectors', () => {
    for (const full of [false, true]) {
      const g = fromDiscover(disc as unknown as DiscoverResponse, full)
      const rings = ringsOf(g.nodes, 'market')
      const mine = new Set(g.nodes.filter((n) => n.isStart).map((n) => rings.get(n.id)))
      const rest = g.nodes.filter((n) => !n.isStart).map((n) => rings.get(n.id)!)
      expect([...mine]).toEqual([full ? 3 : 2])
      expect(Math.max(...rest)).toBeLessThan([...mine][0]!)
      expect(Math.min(...rest)).toBe(1)
    }
  })
  it('grows with the number of links', () => {
    const d = degrees(graph.edges)
    expect(d.get(csharp.id)).toBe(12)
    expect(graph.edges).toHaveLength(50)
    expect(nodeRadius(12)).toBeGreaterThan(nodeRadius(3))
    expect(nodeRadius(10_000)).toBe(10)
  })
})

describe('connections and labels', () => {
  it('groups a node’s links by relation and strength, essential first', () => {
    const groups = connections(graph, csharp.id)
    expect(groups.reduce((n, g) => n + g.nodes.length, 0)).toBe(12)
    expect(groups[0].heading).toBe('Needed by, essential')
    expect(groups.map((g) => g.heading)).toContain('Broader')
  })
  it('names a policy link as our rule', () => {
    const g = { nodes: [sim('a'), sim('b')], edges: [{ id: '1', source: 'a', target: 'b', label: 'policy' }] }
    expect(connections(g, 'b')[0].heading).toBe('Comes from, Talent Angels rule (learn-order-v1)')
  })
  it('lists a neighbour once when two links join the same pair', () => {
    const g = { nodes: [sim('a'), sim('b')], edges: [{ id: '1', source: 'a', target: 'b', label: 'optional' }, { id: '2', source: 'a', target: 'b', label: 'optional' }] }
    expect(connections(g, 'a').flatMap((x) => x.nodes.map((n) => n.id))).toEqual(['b'])
  })
  it('writes kinds as words', () => {
    expect(['Skill', 'SkillGroup', 'ISCOGroup'].map(kindName)).toEqual(['Skill', 'Skill group', 'ISCO group'])
  })
  it('keeps the most important labels, without overlaps, up to the cap', () => {
    const box = (id: string, y: number, priority: number, force = false) => ({ id, x: 0, y, w: 50, priority, force })
    expect([...pickLabels([box('low', 0, 1), box('high', 4, 5), box('far', 100, 1)])]).toEqual(['high', 'far'])
    expect(pickLabels([box('a', 0, 5), box('hover', 2, 0, true)]).has('hover')).toBe(true)
    expect(pickLabels(Array.from({ length: 30 }, (_, i) => box(`n${i}`, i * 40, i))).size).toBe(14)
  })
})
