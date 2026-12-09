const LABELS: Record<string, string> = { esco: 'ESCO', onet: 'O*NET', sfia: 'SFIA', bls: 'BLS', jobtech: 'JobTech' }

export const suiteLabel = (suite: string) => LABELS[suite] ?? suite.toUpperCase()

/** Readable text for an engine warning such as `ambiguous` or `via_esco:chef`. */
/** Machine notes the server attaches for its own renderers (ranking policy, scores, the encoded
 *  learning order, which side a pick is for): never shown as words. */
const INTERNAL = /^(?:ranked|route_scores|learning_order|pathfind_side):/

/** The notes a person should read, in plain words. */
export function warningLabels(ws: readonly string[]): string[] {
  return ws.filter((w) => !INTERNAL.test(w)).map(warningLabel)
}

export function warningLabel(w: string): string {
  if (w === 'ambiguous') return 'Several matches'
  if (w === 'not_found') return 'No match'
  if (w === 'guided') return 'Guided match'
  const also = /^also_matched:(\d+)$/.exec(w)
  if (also) return `${also[1]} other matches`
  const via = /^via_([a-z]+):(.+)$/.exec(w)
  if (via) return `Found via ${suiteLabel(via[1])}: ${via[2]}`
  return w.replaceAll('_', ' ')
}

export const nodeHref = (id: string) => `/node/${encodeURIComponent(id)}`

/** Readable text for a per-suite status from map, successors, pathfind or roadmap. */
export function statusLabel(status: string): string {
  const s: Record<string, string> = {
    mapped: 'Mapped', ok: 'Found', ambiguous: 'Several matches', not_found: 'No match', not_searched: 'Not searched',
    via_crosswalk: 'Mapped via another taxonomy', no_route: 'No route found', no_order_data: 'No order data',
    same_start_and_target: 'Same start and target',
  }
  return s[status] ?? (status.startsWith('error') ? 'Error' : status.replaceAll('_', ' '))
}

const COMMAND_TITLES: Record<string, string> = {
  map: 'Map', successors: 'What comes next', predecessors: 'What comes before', roadmap: 'Path', discover: 'Market list', tag: 'Tagging',
}

/** A conversation is named after its first message; a slash command reads like its tab title. */
export function threadTitle(raw: string): string {
  const m = /^\/(\w+)\s*(.*)$/.exec(raw.trim())
  const name = m && COMMAND_TITLES[m[1]]
  if (!name) return raw
  const rest = m[2].replace(/\s--.*$/, '').trim()
  return rest ? `${name}: ${rest}` : name
}

/** The kernel writes "- 1. Foundations: …": a number inside a bullet draws both marks, so drop the bullet. */
export function tidyLists(markdown: string): string {
  return markdown.replace(/^(\s*)[-*] (?=\d+\. )/gm, '$1')
}
