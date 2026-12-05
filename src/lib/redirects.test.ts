import { describe, expect, it } from 'vitest'
import { legacyTarget, MARKET_HINT, TAG_HINT } from './redirects'

const p = (s: string) => new URLSearchParams(s)

describe('legacyTarget', () => {
  it('turns a map link into the map command', () => {
    expect(legacyTarget('/map', p('start=object-oriented%20programming'))).toBe('/map object-oriented programming')
  })

  it('keeps route mode and the walk flags', () => {
    expect(legacyTarget('/map', p('route_from=a&route_to=b&depth=3'))).toBe('/map --route a | b --depth 3')
    expect(legacyTarget('/next', p('skill=sql&breadth=2'))).toBe('/successors sql --breadth 2')
  })

  it('turns a path link into a sentence', () => {
    expect(legacyTarget('/path', p('from=nurse&to=midwife'))).toBe('path from nurse to midwife')
  })

  it('turns next into successors', () => {
    expect(legacyTarget('/next', p('skill=marketing%20principles'))).toBe('/successors marketing principles')
  })

  it('keeps a search query as it is', () => {
    expect(legacyTarget('/search', p('q=chef'))).toBe('chef')
  })

  it('sends market and tagging to their hints', () => {
    expect(legacyTarget('/market', p('example=1'))).toBe(MARKET_HINT)
    expect(legacyTarget('/tagging', p(''))).toBe(TAG_HINT)
  })

  it('has nothing for a page that was not removed', () => {
    expect(legacyTarget('/settings', p(''))).toBe('')
  })
})
