import { createContext, use, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { api } from '@/api/client'
import { useSettings } from '@/api/settings'
import type { HealthResponse } from '@/api/types'

interface HealthState {
  health: HealthResponse | null
  error: string | null
  loading: boolean
  refresh: () => void
}

const HealthContext = createContext<HealthState | null>(null)

/** Fetches /v1/health once, and again when the data source changes or on refresh. */
export function HealthProvider({ children }: { children: ReactNode }) {
  const { mock, fallback } = useSettings()
  const [health, setHealth] = useState<HealthResponse | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [tick, setTick] = useState(0)

  useEffect(() => {
    const ctl = new AbortController()
    setLoading(true)
    api
      .health(ctl.signal)
      .then((h) => { setHealth(h); setError(null) })
      .catch((e: unknown) => {
        if (ctl.signal.aborted) return
        setHealth(null)
        setError(e instanceof Error ? e.message : 'Health check failed')
      })
      .finally(() => { if (!ctl.signal.aborted) setLoading(false) })
    return () => ctl.abort()
  }, [mock, fallback, tick])

  const refresh = useCallback(() => setTick((t) => t + 1), [])
  const value = useMemo(() => ({ health, error, loading, refresh }), [health, error, loading, refresh])
  return <HealthContext value={value}>{children}</HealthContext>
}

export function useHealth(): HealthState {
  const ctx = use(HealthContext)
  if (!ctx) throw new Error('useHealth needs a HealthProvider')
  return ctx
}
