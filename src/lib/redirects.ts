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
  const flags = ['depth', 'breadth', 'suites'].filter((k) => v(k)).map((k) => ` --${k} ${v(k)}`).join('')
  switch (pathname) {
    case '/map':
      if (v('route_from') && v('route_to')) return `/map --route ${v('route_from')} | ${v('route_to')}${flags}`
      return `/map ${v('start')}${flags}`.trim()
    case '/path':
      return `path from ${v('from')} to ${v('to')}`.trim()
    case '/next':
      return `/successors ${v('skill')}${flags}`.trim()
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
