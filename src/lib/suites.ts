const LABELS: Record<string, string> = { esco: 'ESCO', onet: 'O*NET', sfia: 'SFIA', bls: 'BLS', jobtech: 'JobTech' }

export const suiteLabel = (suite: string) => LABELS[suite] ?? suite.toUpperCase()

/** Readable text for an engine warning such as `ambiguous` or `via_esco:chef`. */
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
