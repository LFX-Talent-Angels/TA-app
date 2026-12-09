/** What the five default taxonomies add, and the licence each is used under. */
export interface Taxonomy {
  id: string
  name: string
  /** What it adds that the others do not. */
  adds: string
  license: string
}

export const TAXONOMIES: Taxonomy[] = [
  { id: 'esco', name: 'ESCO', adds: 'Multilingual skills and occupations, and the links between them.', license: 'European Commission reuse terms' },
  { id: 'onet', name: 'O*NET', adds: 'US occupations with their tasks, tools and software.', license: 'CC BY 4.0' },
  { id: 'sfia', name: 'SFIA', adds: 'IT skills and levels of responsibility. Its structure only, not its licensed text.', license: 'SFIA Foundation, structure only' },
  { id: 'bls', name: 'BLS', adds: 'US pay and outlook: median wage, projected growth and yearly openings.', license: 'US government public data' },
  { id: 'jobtech', name: 'JobTech', adds: 'Swedish occupation names and labour market signal.', license: 'CC0' },
]

export interface Proposal {
  name: string
  url: string
  publisher: string
  license: string
  gap: string
  sample: string
}

const ISSUE = 'https://github.com/LFX-Talent-Angels/TA-taxonomies/issues/new'

/**
 * The prefilled GitHub issue a proposal opens. URLSearchParams encodes every value, so a name,
 * URL or licence containing `&`, `#` or a space cannot break the query string.
 */
export function proposalUrl(p: Proposal): string {
  const body = [
    `Name: ${p.name}`,
    `URL: ${p.url}`,
    `Publisher: ${p.publisher}`,
    `License: ${p.license}`,
    `Gap it fills: ${p.gap}`,
    `Sample data: ${p.sample}`,
    '',
    'Licensing is reviewed before anything is loaded (ADR-0006: a pointer, not a payload).',
  ].join('\n')
  return `${ISSUE}?${new URLSearchParams({ title: `Propose taxonomy: ${p.name}`, body })}`
}
