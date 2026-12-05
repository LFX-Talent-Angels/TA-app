import { describe, expect, it } from 'vitest'
import { formatFacts } from './facts'
import { suiteLabel, threadTitle, tidyLists, warningLabel, warningLabels } from './suites'

describe('formatFacts', () => {
  const bls = {
    median_wage_annual: 135980, wage_period: 'May 2025', employment_change_pct: 10.2, openings_annual: 95300,
    projection_cycle: '2025-2035', projection_code: '15-1252', projection_aggregate: false, entry_education: "Bachelor's degree",
  }
  it('formats the known BLS keys with source and period', () => {
    const f = formatFacts(bls, 'bls')
    expect(f[0]).toEqual({ label: 'Median annual wage', value: '$135,980', source: 'BLS, May 2025' })
    expect(f[1]).toEqual({ label: 'Employment change', value: '+10.2%', source: 'BLS, projected 2025-2035' })
    expect(f[2].value).toBe('95,300')
  })
  it('hides period keys and a false aggregate flag', () => {
    const labels = formatFacts(bls, 'bls').map((x) => x.label)
    expect(labels).not.toContain('Wage period')
    expect(labels).not.toContain('Occupation group')
  })
  it('formats unknown keys generically with the suite as source', () => {
    expect(formatFacts({ ssyk_code: '5120' }, 'jobtech')).toEqual([{ label: 'Ssyk code', value: '5120', source: 'JobTech' }])
  })
})

describe('labels', () => {
  it('names suites and warnings', () => {
    expect(suiteLabel('onet')).toBe('O*NET')
    expect(warningLabel('ambiguous')).toBe('Several matches')
    expect(warningLabel('via_esco:chef')).toBe('Found via ESCO: chef')
    expect(warningLabels(['ranked:route-rank-v1', 'route_scores:0.6', 'learning_order:[]', 'pathfind_side:start', 'not_found'])).toEqual(['No match'])
  })
})

describe('threadTitle', () => {
  it('reads a command like its tab title and leaves plain questions alone', () => {
    expect(threadTitle('/map use object-oriented programming --depth 2')).toBe('Map: use object-oriented programming')
    expect(threadTitle('/predecessors SQL')).toBe('What comes before: SQL')
    expect(threadTitle('compare web developer and software developer')).toBe('compare web developer and software developer')
    expect(threadTitle('/nope x')).toBe('/nope x')
  })
})

describe('tidyLists', () => {
  it('drops a bullet in front of a number', () => {
    expect(tidyLists('- 1. Foundations\n- 2. Core\n- plain\n- 2026 was a year')).toBe('1. Foundations\n2. Core\n- plain\n- 2026 was a year')
  })
})
