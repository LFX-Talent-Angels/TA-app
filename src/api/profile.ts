import { useSyncExternalStore } from 'react'

const KEY = 'ta.profile.v1'

function load(): string | null {
  try {
    return localStorage.getItem(KEY)
  } catch {
    return null
  }
}

let current = load()
const listeners = new Set<() => void>()

export const getProfile = () => current

/** The chosen profile id (sent as X-TA-User), or null. Remembered in localStorage when it works. */
export function setProfile(id: string | null) {
  current = id
  try {
    if (id) localStorage.setItem(KEY, id)
    else localStorage.removeItem(KEY)
  } catch {
    /* not remembered; still applies for this page view */
  }
  listeners.forEach((l) => l())
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

export const useProfile = () => useSyncExternalStore(subscribe, getProfile)
