import { describe, expect, it } from 'vitest'
import { proposalUrl, TAXONOMIES } from './taxonomies'

describe('proposalUrl', () => {
  it('builds a correctly encoded issue URL', () => {
    const url = proposalUrl({
      name: 'Skills & Roles',
      url: 'https://example.org/data?x=1&y=2',
      publisher: 'Example Org',
      license: 'CC BY 4.0',
      gap: 'Swedish trade certifications',
      sample: 'https://example.org/sample.csv',
    })
    const u = new URL(url)
    expect(`${u.origin}${u.pathname}`).toBe('https://github.com/LFX-Talent-Angels/TA-taxonomies/issues/new')
    expect(u.searchParams.get('title')).toBe('Propose taxonomy: Skills & Roles')
    const body = u.searchParams.get('body') ?? ''
    expect(body).toContain('Name: Skills & Roles')
    expect(body).toContain('URL: https://example.org/data?x=1&y=2')
    expect(body).toContain('Gap it fills: Swedish trade certifications')
    expect(body).toContain('Licensing is reviewed before anything is loaded')
    // The ampersand inside a value is encoded, so it cannot start a new query parameter.
    expect(url).toContain('%26')
  })

  it('lists the five default taxonomies with a licence each', () => {
    expect(TAXONOMIES.map((t) => t.name)).toEqual(['ESCO', 'O*NET', 'SFIA', 'BLS', 'JobTech'])
    for (const t of TAXONOMIES) expect(t.license.length).toBeGreaterThan(0)
  })
})
