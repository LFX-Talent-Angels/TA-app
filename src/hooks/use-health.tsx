import { createContext, use, useMemo, type ReactNode } from 'react'
import { api } from '@/api/client'
import { useSettings } from '@/api/settings'
import type { HealthResponse } from '@/api/types'
import { useAsync } from '@/hooks/use-async'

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
  const { data, error, loading, retry } = useAsync((s) => api.health(s), `${mock}|${fallback}`)
  const value = useMemo(() => ({ health: data ?? null, error: error ?? null, loading, refresh: retry }), [data, error, loading, retry])
  return <HealthContext value={value}>{children}</HealthContext>
}

export function useHealth(): HealthState {
  const ctx = use(HealthContext)
  if (!ctx) throw new Error('useHealth needs a HealthProvider')
  return ctx
}
