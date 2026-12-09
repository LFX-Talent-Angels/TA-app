import { describe, expect, it } from 'vitest'
import predecessors from '../fixtures/predecessors.json'
import type { PathfindRoute, SuccessorsResponse } from '@/api/types'
import { fitColumns, layoutFlow, LIMIT, routesFlow, stepsFlow, walkFlow, wrap, type FlowColumn, statedOnly } from './flow-layout'

const column = (title: string, ...labels: string[]): FlowColumn => ({ title, nodes: labels.map((l) => ({ id: l, label: l })) })
const size = { width: 160, gap: 32 }
const before = (predecessors as unknown as SuccessorsResponse).suites.esco

describe('walkFlow', () => {
  it('going back: the earliest depth is the left column and the skill itself is the right one', () => {
    const f = walkFlow(before.nodes!, before.edges!, true)
    expect(f.columns.map((c) => c.title)).toEqual(['2 steps before', '1 step before', 'This skill'])
    expect(f.columns.at(-1)!.nodes).toEqual([{ id: before.start!.id, label: before.start!.label, end: true }])
    expect(f.edges.filter((e) => e.stated)).toHaveLength(2)
    expect(f.edges.filter((e) => !e.stated)).toHaveLength(4)
  })

  it('going forward: the skill is on the left', () => {
    const f = walkFlow(before.nodes!, before.edges!, false)
    expect(f.columns.map((c) => c.title)).toEqual(['This skill', '1 step after', '2 steps after'])
  })
})

describe('layoutFlow', () => {
  const columns = [column('You are', 'start'), column('Step 1', 'zeta', 'alpha', 'a much longer skill name that has to wrap', 'beta', 'gamma', 'delta')]
  const edges = columns[1].nodes.map((n) => ({ from: 'start', to: n.id, stated: n.id === 'alpha' }))

  it('puts one column per step, left to right, with rows sorted by label', () => {
    const f = layoutFlow(columns, edges, size, new Set([1]))
    expect(f.columns.map((c) => c.x)).toEqual([0, 192])
    expect(f.columns[1].boxes.map((b) => b.label)).toEqual(['a much longer skill name that has to wrap', 'alpha', 'beta', 'delta', 'gamma', 'zeta'])
    expect(f.width).toBe(352)
  })

  it('never overlaps two rows, wrapped ones included, and stays inside the height', () => {
    const f = layoutFlow(columns, edges, { width: 130, gap: 32 }, new Set([1]))
    const boxes = f.columns[1].boxes
    expect(boxes[0].lines.length).toBeGreaterThan(1)
    boxes.slice(1).forEach((b, i) => expect(b.y).toBeGreaterThan(boxes[i].y + boxes[i].h))
    expect(boxes.at(-1)!.y + boxes.at(-1)!.h).toBeLessThanOrEqual(f.height)
  })

  it('cuts a long column to "+N more", and opens it on request or for the selected node', () => {
    const shut = layoutFlow(columns, edges, size)
    expect(shut.columns[1].boxes).toHaveLength(LIMIT)
    expect(shut.columns[1].more).toMatchObject({ count: 2, firstId: 'gamma' })
    // Both cut rows share one connector, to the "+2 more" line.
    expect(shut.wires).toHaveLength(LIMIT + 1)
    expect(layoutFlow(columns, edges, size, new Set([1])).columns[1].boxes).toHaveLength(6)
    expect(layoutFlow(columns, edges, size, new Set(), 'zeta').columns[1].more).toBeUndefined()
    expect(layoutFlow(columns, edges, size, new Set(), 'alpha').columns[1].more).toBeDefined()
  })

  it('never cuts a column to "+1 more"', () => {
    expect(layoutFlow([column('a', 'a', 'b', 'c', 'd', 'e')], [], size).columns[0].boxes).toHaveLength(LIMIT + 1)
  })

  it('draws a stated link once, as stated, even where the policy also joins the pair', () => {
    const f = layoutFlow([column('a', 'one'), column('b', 'two')], [{ from: 'one', to: 'two', stated: false }, { from: 'one', to: 'two', stated: true }], size)
    expect(f.wires).toEqual([{ d: expect.stringMatching(/^M160 /), stated: true }])
  })
})

describe('fitColumns', () => {
  const five = Array.from({ length: 5 }, (_, i) => column(String(i), 'define requirements'))

  it('fills the room up to 200, and closes the gaps before narrowing further', () => {
    expect(fitColumns(1400, five)).toEqual({ width: 200, gap: 32 })
    expect(fitColumns(664, five)).toEqual({ width: 116, gap: 20 })
  })

  it('never narrows a column below its longest word', () => {
    expect(fitColumns(300, [column('a', 'administration'), column('b', 'x')]).width).toBeGreaterThanOrEqual(14 * 7.7 + 20)
  })
})

describe('stepsFlow and routesFlow', () => {
  it('joins every step to the next by policy and adds the stated prerequisites', () => {
    const f = stepsFlow(
      { id: 'from', label: 'from' },
      { id: 'to', label: 'to' },
      [{ title: 'Step 1', more: 2, items: [{ id: 'a', label: 'a' }] }, { title: 'Step 2', more: 0, items: [{ id: 'b', label: 'b', needs: ['a'] }] }],
    )
    expect(f.columns.map((c) => c.title)).toEqual(['You are', 'Step 1', 'Step 2', 'Goal'])
    expect(f.columns[1].unsent).toBe(2)
    expect(f.edges.filter((e) => e.stated)).toEqual([{ from: 'a', to: 'b', stated: true }])
    expect(f.edges.filter((e) => !e.stated).map((e) => `${e.from}>${e.to}`)).toEqual(['from>a', 'a>b', 'b>to'])
  })

  it('keeps the target in the last column and a shared stop once', () => {
    const route = (...ids: string[]): PathfindRoute => ({ node_ids: ids, labels: ids, score: null })
    const f = routesFlow([route('s', 'x', 'y', 't'), route('s', 'x', 't')])
    expect(f.columns.map((c) => c.nodes.map((n) => n.id))).toEqual([['s'], ['x'], ['y'], ['t']])
    expect(f.edges.every((e) => e.stated)).toBe(true)
  })
})

it('wrap breaks between words and cuts a word that cannot fit', () => {
  expect(wrap('use object-oriented programming', 12)).toEqual(['use', 'object-orien', 'ted', 'programming'])
  expect(wrap('plan digital marketing', 14)).toEqual(['plan digital', 'marketing'])
})

describe('statedOnly', () => {
  it('keeps what is still reachable through stated links', () => {
    const n = (id: string, depth: number) => ({ id, label: id, kind: 'Skill', cite: '', depth, reuse_level: null })
    const out = statedOnly([n('s', 0), n('a', 1), n('b', 1), n('c', 2)], [
      { from_id: 's', to_id: 'a', kind: 'stated', reason: '' },
      { from_id: 's', to_id: 'b', kind: 'policy', reason: '' },
      { from_id: 'b', to_id: 'c', kind: 'stated', reason: '' },
    ])
    expect(out.nodes.map((x) => x.id)).toEqual(['s', 'a'])
    expect(out.edges).toHaveLength(1)
  })
})
