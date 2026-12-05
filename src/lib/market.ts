import type { DiscoverResponse, DiscoverSummary } from '@/api/types'
import { suiteLabel } from './suites'

export const EXAMPLE_ITEMS = [
  'web developer',
  'data analyst',
  'database administrator',
  'SQL',
  'Python (computer programming)',
  'cloud technologies',
  'use object-oriented programming',
]

/** The API accepts at most 100 items (MAX_ITEMS). */
export const MAX_ITEMS = 100

/** One item per line; for a .csv file, the first column. Blank lines and repeats are dropped. */
export function parseItems(text: string, csv = false): string[] {
  const out: string[] = []
  for (const raw of text.split(/\r?\n/)) {
    let line = raw.trim()
    if (csv) {
      const m = /^"((?:[^"]|"")*)"|^([^,]*)/.exec(line)
      line = (m?.[1]?.replaceAll('""', '"') ?? m?.[2] ?? '').trim()
    }
    if (line && !out.includes(line)) out.push(line)
  }
  return out
}

/** "item=node id" strings for the API. One pick per item and taxonomy: the last choice wins. */
export function buildPicks(chosen: { item: string; id: string }[]): string[] {
  const byKey = new Map<string, string>()
  for (const c of chosen) byKey.set(`${c.item}\u0000${c.id.split(':')[0]}`, `${c.item}=${c.id}`)
  return [...byKey.values()]
}

const FIELDS: [keyof DiscoverSummary, string][] = [
  ['resolved_items', 'items resolved'],
  ['links', 'links'],
  ['connectors', 'connectors'],
  ['clusters', 'clusters'],
  ['not_in_any_taxonomy', 'not in any taxonomy'],
]

/** What changed between two runs, for the before/after line. Unchanged fields are left out. */
export function summaryDelta(before: DiscoverSummary, after: DiscoverSummary) {
  return FIELDS.filter(([k]) => before[k] !== after[k]).map(([k, label]) => ({ label, before: before[k] as number, after: after[k] as number }))
}

/**
 * Connectors that are not on the user's own list, the ones tying the most items first.
 * The engine's order (broad and tool-only last) is kept within a tie.
 */
export function unexpectedConnections(d: Pick<DiscoverResponse, 'connectors' | 'items' | 'resolved'>): DiscoverResponse['connectors'] {
  const ids = new Set(d.resolved.flatMap((r) => (r.id ? [r.id] : [])))
  const names = new Set(d.items.map((i) => i.item.toLowerCase()))
  return d.connectors.filter((c) => !ids.has(c.id) && !names.has(c.label.toLowerCase())).sort((a, b) => b.item_count - a.item_count)
}

/** The engine's reason for a verdict, with taxonomy names as the app writes them. */
export const guessDetail = (detail: string) => detail.replace(/\b(esco|onet|sfia|bls|jobtech)\b/g, (id) => suiteLabel(id)).replace(/\bedges?\b/g, (e) => (e === 'edge' ? 'step' : 'steps'))
