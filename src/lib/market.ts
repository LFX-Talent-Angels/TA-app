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

const cell = (v: unknown) => {
  const s = v === null || v === undefined ? '' : String(v)
  return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s
}
const row = (cells: unknown[]) => cells.map(cell).join(',')

/** Items, links and connectors as one CSV: three tables, each with a header row, split by a blank line. */
export function toCsv(d: DiscoverResponse): string {
  const items = [
    row(['item', 'status', 'resolved_in', 'unclear_in', 'connected', 'not_in_any_taxonomy']),
    ...d.items.map((i) => row([i.item, i.status, i.resolved_in.map(suiteLabel).join('; '), i.unclear_in.map(suiteLabel).join('; '), i.connected ? 'yes' : 'no', i.not_in_any_taxonomy ? 'yes' : 'no'])),
  ]
  const links = [
    row(['link_a', 'link_b', 'relation', 'strength', 'suite']),
    ...d.links.map((l) => row([l.a, l.b, l.relation, l.strength, l.suite])),
  ]
  const connectors = [
    row(['connector', 'kind', 'suite', 'item_count', 'items', 'broad', 'tool_only']),
    ...d.connectors.map((c) => row([c.label, c.kind, c.suite, c.item_count, c.items.map((i) => i.item).join('; '), c.broad ? 'yes' : 'no', c.tool_only ? 'yes' : 'no'])),
  ]
  return [items, links, connectors].map((t) => t.join('\n')).join('\n\n') + '\n'
}

/** Saves text as a file in the browser. */
export function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  URL.revokeObjectURL(url)
}
