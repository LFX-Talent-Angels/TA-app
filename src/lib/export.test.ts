import { describe, expect, it } from 'vitest'
import disc from '../fixtures/disc-plain.json'
import map from '../fixtures/map.json'
import pathfind from '../fixtures/pathfind.json'
import predecessors from '../fixtures/predecessors.json'
import roadmap from '../fixtures/roadmap.json'
import type { DiscoverResponse, MapResponse, PathfindResponse, RoadmapResponse, SuccessorsResponse } from '@/api/types'
import { answerMarkdown, caption, fileName, mapCsv, marketCsv, pathCsv, pathMarkdown, slug, toCsv, walkCsv, walkMarkdown } from './export'
import { fromMap } from './graph'

const BOM = '﻿'
const lines = (csv: string) => csv.slice(1).split('\r\n').filter(Boolean)

describe('toCsv', () => {
  it('starts with a BOM and ends every row with CRLF', () => {
    expect(toCsv([['a', 'b'], [1, null]])).toBe(`${BOM}a,b\r\n1,\r\n`)
  })
  it('defuses cells that a spreadsheet would run as a formula', () => {
    for (const start of ['=', '+', '-', '@', '\t']) expect(toCsv([[`${start}SUM(A1)`]])).toBe(`${BOM}'${start}SUM(A1)\r\n`)
    expect(toCsv([['\rcmd']])).toBe(`${BOM}"'\rcmd"\r\n`)
    expect(toCsv([['=HYPERLINK("x","y")']])).toBe(`${BOM}"'=HYPERLINK(""x"",""y"")"\r\n`)
    // A number is not text a user typed.
    expect(toCsv([[-2]])).toBe(`${BOM}-2\r\n`)
  })
  it('quotes commas, quotes and newlines', () => {
    expect(toCsv([['a,b', 'say "x"', 'two\nlines', 'Kock à la carte']])).toBe(`${BOM}"a,b","say ""x""","two\nlines",Kock à la carte\r\n`)
  })
})

describe('file names', () => {
  it('slugs the title', () => {
    expect(fileName('Map: use object-oriented programming', 'csv')).toBe('map-use-object-oriented-programming.csv')
    expect(slug('Path: C++ / C# to Kallskänka…')).toBe('path-c-c-to-kallskanka')
    expect(slug('../..')).toBe('export')
    expect(slug('a'.repeat(200))).toHaveLength(80)
  })
  it('captions with taxonomies, date and the sample mark', () => {
    expect(caption('T', ['esco', 'esco', 'onet'], true, new Date(2026, 11, 5)).meta).toBe('ESCO, O*NET · 2026-12-05 · Sample data')
    expect(caption('T', ['esco'], false, new Date(2026, 0, 2)).meta).toBe('ESCO · 2026-01-02')
  })
})

describe('graph CSV', () => {
  it('writes one row per map link', () => {
    const g = fromMap(map as unknown as MapResponse)
    const rows = lines(mapCsv(g))
    expect(rows[0]).toBe('from,from_id,relation,strength,to,to_id,source')
    expect(rows).toHaveLength(1 + g.edges.length)
    expect(rows[1].startsWith('use object-oriented programming,esco:skill:')).toBe(true)
    expect(rows[1].endsWith(',ESCO')).toBe(true)
  })
  it('keeps market items, links and connectors apart by section', () => {
    const d = disc as unknown as DiscoverResponse
    const rows = lines(marketCsv(d))
    expect(rows[0].startsWith('section,name,id,')).toBe(true)
    const count = (s: string) => rows.filter((r) => r.startsWith(`${s},`)).length
    expect([count('item'), count('link'), count('connector')]).toEqual([d.items.length, d.links.length, d.connectors.length])
  })
  it('writes one row per walk link, marked with where the link comes from', () => {
    const res = predecessors as unknown as SuccessorsResponse
    const rows = lines(walkCsv(res))
    expect(rows[0]).toBe('taxonomy,from,from_id,to,to_id,link_source,reason,source')
    expect(rows).toHaveLength(1 + res.suites.esco.edges!.length)
    expect(rows.slice(1).every((r) => /,(Stated by [^,]+|Talent Angels rule \(learn-order-v1\)),/.test(r))).toBe(true)
  })
})

describe('path and walk text', () => {
  const pf = pathfind as unknown as PathfindResponse
  const rm = roadmap as unknown as RoadmapResponse

  it('writes a path as a checklist with the gap and the routes', () => {
    const out = pathMarkdown('Path: web developer to software developer', pf, rm)
    expect(out.startsWith('# Path: web developer to software developer\n\n## ESCO: web developer to software developer\n\n### Learning order\n\n#### Step 1\n\n- [ ] engineering principles\n')).toBe(true)
    expect(out).toContain('### Skill gap\n\n#### Essential (')
    expect(out).toContain('- [ ] develop automated migration methods')
    expect(out).toContain('### Routes')
    expect(out).toContain('1. web developer → ')
    expect(out).toContain('Ordered by Talent Angels rule learn-order-v1')
    expect(out).not.toContain('stated_prerequisite')
  })
  it('writes the path CSV with order, gap and route rows', () => {
    const rows = lines(pathCsv(pf, rm))
    expect(rows[0]).toBe('section,taxonomy,step,skill,id,link_source,note')
    expect(rows[1]).toMatch(/^learning order,ESCO,1,engineering principles,esco:skill:[\w-]+,Talent Angels rule/)
    expect(rows.some((r) => r.startsWith('gap,ESCO,,'))).toBe(true)
    expect(rows.some((r) => r.startsWith('route,ESCO,0,web developer,'))).toBe(true)
    // A roadmap on its own still gives its order.
    expect(lines(pathCsv(null, rm)).every((r, i) => i === 0 || r.startsWith('learning order,'))).toBe(true)
  })
  it('writes what comes before as depth groups, earliest first', () => {
    const out = walkMarkdown('What comes before: align software', predecessors as unknown as SuccessorsResponse)
    expect(out.indexOf('### 2 steps before')).toBeLessThan(out.indexOf('### 1 step before'))
    expect(out).toContain('- [ ] [ICT system integration](http://data.europa.eu/')
    expect(out).toContain('comes before align software with system architectures (')
  })
})

describe('answerMarkdown', () => {
  it('keeps the origin line and turns citations into links', () => {
    const node = { id: 'esco:skill:1', suite: 'esco', source: 'esco', source_id: 'http://data.europa.eu/esco/skill/1', kind: 'Skill', pref_label: 'C [sharp]', alt_labels: [], description: null, facts: {} }
    const result = { capability: 'locate', suite: 'esco', nodes: [node, { ...node, source_id: '35-2014', suite: 'bls', pref_label: 'Cooks' }], edges: [], evidence: [], confidence: 1, warnings: [], routes: [] }
    expect(answerMarkdown('Written by the model', 'Hello', [result])).toBe(
      '_Written by the model_\n\nHello\n\nSources:\n\n- [C \\[sharp\\]](http://data.europa.eu/esco/skill/1) (Skill in ESCO)\n- Cooks (Skill in BLS, id 35-2014)\n',
    )
    expect(answerMarkdown(null, '/help', [])).toBe('/help\n')
  })
})
