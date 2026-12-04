import { EXAMPLE_ITEMS } from './market'

/** What `/market` becomes: a new chat with the example list already in the composer. */
export const MARKET_HINT = `Map how these connect: ${EXAMPLE_ITEMS.slice(0, 4).join(', ')}`

/** What `/tagging` becomes: a new chat that says what tagging needs first. */
export const TAG_HINT = 'Tag against the taxonomies: attach a file, then ask me to tag its rows'

/**
 * The command a removed page becomes. Old links keep working because each one lands in a new
 * chat with the equivalent request already typed, never sent.
 */
export function legacyTarget(pathname: string, params: URLSearchParams): string {
  const v = (k: string) => (params.get(k) ?? '').trim()
  switch (pathname) {
    case '/map':
      return `/map ${v('start')}`.trim()
    case '/path':
      return `path from ${v('from')} to ${v('to')}`.trim()
    case '/next':
      return `/successors ${v('skill')}`.trim()
    case '/search':
      return v('q')
    case '/market':
      return MARKET_HINT
    case '/tagging':
      return TAG_HINT
    default:
      return ''
  }
}
