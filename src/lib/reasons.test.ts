import { describe, expect, it } from 'vitest'
import { explainReason, explainReasons } from './reasons'

describe('explainReason', () => {
  it('reads ESCO knowledge and skill tags', () => {
    expect(explainReason('esco:knowledge')).toBe('ESCO knowledge')
    expect(explainReason('esco:skill')).toBe('ESCO skill')
  })
  it('reads reuse levels', () => {
    expect(explainReason('esco:reuse:cross-sector')).toBe('reusable across sectors')
    expect(explainReason('esco:reuse:unknown')).toBe('reuse not stated')
    expect(explainReason('esco:reuse:odd-level')).toBe('reuse: odd level')
  })
  it('passes a tag it does not know through, and joins several', () => {
    expect(explainReason('plain text')).toBe('plain text')
    expect(explainReasons(['esco:knowledge', 'esco:reuse:sector-specific'])).toBe('ESCO knowledge; specific to a sector')
  })
})
