import { useSyncExternalStore } from 'react'

export interface ApiSettings {
  /** Serve recorded fixtures instead of calling the API. */
  mock: boolean
  /** When a live call cannot reach the API, serve fixtures instead of failing. */
  fallback: boolean
  /** Not persisted: true once a live call was answered from fixtures. */
  usingFallback: boolean
}

const KEY = 'ta.settings.v1'
export const API_URL: string = (import.meta.env.VITE_TA_API_URL as string | undefined) || 'http://127.0.0.1:8000'
const envMock = import.meta.env.VITE_TA_MOCK === '1'

function load(): ApiSettings {
  const base: ApiSettings = { mock: envMock, fallback: false, usingFallback: false }
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const p = JSON.parse(raw) as Partial<ApiSettings>
      return { ...base, mock: typeof p.mock === 'boolean' ? p.mock : base.mock, fallback: p.fallback === true }
    }
  } catch {
    /* storage blocked or corrupt: use defaults */
  }
  return base
}

let current = load()
const listeners = new Set<() => void>()

export const getSettings = () => current

export function updateSettings(patch: Partial<ApiSettings>) {
  current = { ...current, usingFallback: false, ...patch }
  try {
    localStorage.setItem(KEY, JSON.stringify({ mock: current.mock, fallback: current.fallback }))
  } catch {
    /* not persisted; still applies for this page view */
  }
  listeners.forEach((l) => l())
}

function subscribe(l: () => void) {
  listeners.add(l)
  return () => listeners.delete(l)
}

export const useSettings = () => useSyncExternalStore(subscribe, getSettings)
