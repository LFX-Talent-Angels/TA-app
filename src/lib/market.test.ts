import { describe, expect, it } from 'vitest'
import plain from '../fixtures/disc-plain.json'
import picked from '../fixtures/disc-picked.json'
import type { DiscoverResponse } from '@/api/types'
import { shouldPoll } from './jobs'
import { buildPicks, guessDetail, parseItems, summaryDelta, unexpectedConnections } from './market'

describe('parseItems', () => {
  it('splits lines, trims, drops blanks and repeats', () => {
    expect(parseItems('  SQL \n\nSQL\r\nweb developer\n')).toEqual(['SQL', 'web developer'])
  })
  it('takes the first column of a csv, with quotes', () => {
    expect(parseItems('"Python (computer programming)", x\nSQL,2\n', true)).toEqual(['Python (computer programming)', 'SQL'])
    expect(parseItems('"a, b",1', true)).toEqual(['a, b'])
  })
})

describe('buildPicks', () => {
  it('builds item=id strings, one per item and taxonomy', () => {
    expect(
      buildPicks([
        { item: 'data analyst', id: 'onet:occupation:15-2051.00' },
        { item: 'data analyst', id: 'sfia:skill:DAAN' },
        { item: 'data analyst', id: 'onet:occupation:15-2051.01' },
      ]),
    ).toEqual(['data analyst=onet:occupation:15-2051.01', 'data analyst=sfia:skill:DAAN'])
  })
})

describe('summaryDelta', () => {
  it('reports only changed fields (links 3 to 4, connectors 10 to 17 on the demo list)', () => {
    const d = summaryDelta((plain as unknown as DiscoverResponse).summary, (picked as unknown as DiscoverResponse).summary)
    expect(d).toContainEqual({ label: 'links', before: 3, after: 4 })
    expect(d).toContainEqual({ label: 'connectors', before: 10, after: 17 })
    expect(d.find((x) => x.label === 'clusters')).toBeUndefined()
  })
})

describe('shouldPoll', () => {
  it('polls while running and stops on every end status', () => {
    expect(shouldPoll(null)).toBe(true)
    expect(shouldPoll({ status: 'running' })).toBe(true)
    for (const status of ['done', 'failed', 'cancelled', 'interrupted', 'not_found'] as const) expect(shouldPoll({ status })).toBe(false)
  })
})

describe('unexpectedConnections', () => {
  it('drops what is already on the list and puts the widest ties first', () => {
    const c = (id: string, label: string, item_count: number) => ({ id, label, item_count, kind: 'Skill', suite: 'esco', cite: '', broad: false, tool_only: false, items: [] })
    const out = unexpectedConnections({
      items: [{ item: 'SQL' }, { item: 'Python' }] as DiscoverResponse['items'],
      resolved: [{ item: 'Python', suite: 'esco', status: 'resolved', id: 'esco:skill:py' }],
      connectors: [c('a', 'two', 2), c('esco:skill:py', 'Python (language)', 5), c('b', 'sql', 4), c('d', 'three', 3)],
    })
    expect(out.map((x) => x.label)).toEqual(['three', 'two'])
  })
})

describe('guessDetail', () => {
  it('names taxonomies properly and says steps', () => {
    expect(guessDetail('needs link in bls')).toBe('needs link in BLS')
    expect(guessDetail('route of 3 edges')).toBe('route of 3 steps')
  })
})
