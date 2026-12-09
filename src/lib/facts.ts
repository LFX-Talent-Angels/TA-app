import { suiteLabel } from './suites'

export interface Fact {
  label: string
  value: string
  /** Where the number comes from, with its period when the data has one. */
  source: string
}

type Raw = Record<string, string | number | boolean>

const num = (n: unknown) => (typeof n === 'number' ? n.toLocaleString('en-US') : String(n))
const humanize = (k: string) => {
  const s = k.replaceAll('_', ' ')
  return s.charAt(0).toUpperCase() + s.slice(1)
}
const PROJECTION_TEXT: Record<string, string> = {
  entry_education: 'Typical entry education',
  work_experience: 'Work experience',
  job_training: 'On-the-job training',
}

/** Turns a node's `facts` into labelled facts that each carry a source and period. */
export function formatFacts(facts: Raw, suite: string): Fact[] {
  const src = suiteLabel(suite)
  const wage = facts.wage_period ? `${src}, ${facts.wage_period}` : src
  const proj = facts.projection_cycle ? `${src}, projected ${facts.projection_cycle}` : src
  const hidden = new Set(['wage_period', 'projection_cycle', 'projection_code'])
  const out: Fact[] = []
  for (const [k, v] of Object.entries(facts)) {
    if (hidden.has(k)) continue
    if (k === 'projection_aggregate') {
      if (v === true) out.push({ label: 'Occupation group', value: 'Aggregate of several occupations', source: proj })
    } else if (k === 'median_wage_annual') {
      out.push({ label: 'Median annual wage', value: `$${num(v)}`, source: wage })
    } else if (k === 'employment_change_pct' && typeof v === 'number') {
      out.push({ label: 'Employment change', value: `${v > 0 ? '+' : ''}${v}%`, source: proj })
    } else if (k === 'openings_annual') {
      out.push({ label: 'Job openings per year', value: num(v), source: proj })
    } else if (k in PROJECTION_TEXT) {
      out.push({ label: PROJECTION_TEXT[k], value: String(v), source: proj })
    } else {
      out.push({ label: humanize(k), value: typeof v === 'boolean' ? (v ? 'Yes' : 'No') : num(v), source: src })
    }
  }
  return out
}
