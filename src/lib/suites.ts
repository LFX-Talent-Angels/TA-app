const LABELS: Record<string, string> = { esco: 'ESCO', onet: 'O*NET', sfia: 'SFIA', bls: 'BLS', jobtech: 'JobTech' }

export const suiteLabel = (suite: string) => LABELS[suite] ?? suite.toUpperCase()

/** Readable text for an engine warning such as `ambiguous` or `via_esco:chef`. */
export function warningLabel(w: string): string {
  if (w === 'ambiguous') return 'Several matches'
  if (w === 'not_found') return 'No match'
  if (w === 'guided') return 'Guided match'
  const via = /^via_([a-z]+):(.+)$/.exec(w)
  if (via) return `Found via ${suiteLabel(via[1])}: ${via[2]}`
  return w.replaceAll('_', ' ')
}

export const nodeHref = (id: string) => `/node/${encodeURIComponent(id)}`
