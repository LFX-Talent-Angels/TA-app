import { suiteLabel } from './suites'
/** Readable text for the engine's roadmap reason tags ("esco:knowledge", "esco:reuse:cross-sector"). */
const REUSE: Record<string, string> = {
  'cross-sector': 'reusable across sectors',
  'sector-specific': 'specific to a sector',
  'occupation-specific': 'specific to an occupation',
  transversal: 'useful in any job',
  unknown: 'reuse not stated',
}

export function explainReason(tag: string): string {
  const reuse = /^[a-z]+:reuse:(.+)$/.exec(tag)
  if (reuse) return REUSE[reuse[1]] ?? `reuse: ${reuse[1].replaceAll('-', ' ')}`
  const m = /^([a-z]+):(.+)$/.exec(tag)
  if (!m) return tag
  const source = m[1] === 'esco' ? 'ESCO' : m[1] === 'onet' ? 'O*NET' : m[1].toUpperCase()
  return `${source} ${m[2].replaceAll('-', ' ')}`
}

export const explainReasons = (tags: string[]) => tags.map(explainReason).join('; ')

/** The two words for where an order comes from, used everywhere. */
export const RULE = 'Talent Angels rule (learn-order-v1)'
export const statedBy = (suite?: string) => `Stated by ${suite ? suiteLabel(suite) : 'the taxonomy'}`

/** The footnote on anything ordered: whose rule it is, in the app's words. */
export const orderNote = (policy = 'learn-order-v1') => `Ordered by Talent Angels rule ${policy} over official taxonomy data.`
