import { useCallback, useEffect, useEffectEvent, useState } from 'react'

interface State<T> {
  key: string
  data?: T
  error?: string
}

/**
 * Runs `fn` when `key` changes (or on `retry`). `loading` is derived from the key, so no state is
 * set synchronously inside the effect.
 */
export function useAsync<T>(fn: (signal: AbortSignal) => Promise<T>, key: string) {
  const [tick, setTick] = useState(0)
  const [state, setState] = useState<State<T>>({ key: '' })
  const full = `${key}#${tick}`
  const run = useEffectEvent(fn)

  useEffect(() => {
    const ctl = new AbortController()
    run(ctl.signal).then(
      (data) => { if (!ctl.signal.aborted) setState({ key: full, data }) },
      (e: unknown) => { if (!ctl.signal.aborted) setState({ key: full, error: e instanceof Error ? e.message : 'Request failed' }) },
    )
    return () => ctl.abort()
  }, [full])

  const current = state.key === full
  const retry = useCallback(() => setTick((t) => t + 1), [])
  return { data: current ? state.data : undefined, error: current ? state.error : undefined, loading: !current, retry }
}
