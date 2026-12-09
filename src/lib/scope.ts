import { useSyncExternalStore } from 'react'
import { getProfile } from '@/api/profile'

/** The five taxonomies, in the order the sheet and the header count them. */
export const ALL_SUITES = ['esco', 'onet', 'sfia', 'bls', 'jobtech'] as const

const KEY = 'ta.scope.v1'

type Stored = Record<string, string[]>

let cache: Stored | null = null
const listeners = new Set<() => void>()

const all = () => [...ALL_SUITES]
const currentKey = () => getProfile() ?? 'shared'
const valid = (v: unknown): v is string[] =>
  Array.isArray(v) && v.every((s) => typeof s === 'string' && (ALL_SUITES as readonly string[]).includes(s))

function load(): Stored {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const parsed: unknown = JSON.parse(raw)
      if (parsed && typeof parsed === 'object') return parsed as Stored
    }
  } catch {
    /* storage blocked or corrupt: the default scope is every taxonomy */
  }
  return {}
}

// useSyncExternalStore needs the same reference until the value really changes.
let snapshot: { id: string; value: string[] } = { id: '', value: all() }

/** The default scope for the current profile. All five until the person unchecks one. */
export function getScope(): string[] {
  cache ??= load()
  const stored = cache[currentKey()]
  const id = `${currentKey()}|${valid(stored) ? stored.join(',') : '*'}`
  if (snapshot.id !== id) snapshot = { id, value: valid(stored) ? [...stored] : all() }
  return snapshot.value
}

/** Replaces the default scope for the current profile. Remembered in localStorage when it works. */
export function setScope(next: string[]) {
  cache ??= load()
  cache = { ...cache, [currentKey()]: ALL_SUITES.filter((s) => next.includes(s)) }
  try {
    localStorage.setItem(KEY, JSON.stringify(cache))
  } catch {
    /* not persisted; still applies for this page view */
  }
  listeners.forEach((l) => l())
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

export const useScope = () => useSyncExternalStore(subscribe, getScope)

/** `null` (omit the filter) when all or none are checked. */
export const suitesParam = (v: string[]) => (v.length === 0 || v.length === ALL_SUITES.length ? null : v)
