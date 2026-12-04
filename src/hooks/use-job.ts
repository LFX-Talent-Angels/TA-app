import { useEffect, useState } from 'react'
import { api } from '@/api/client'
import type { JobState } from '@/api/types'
import { POLL_MS, shouldPoll } from '@/lib/jobs'

interface Polled {
  id: string
  job?: JobState
  error?: string
}

/** Polls a job every 1.5 s until it ends. Polling stops on any end status and on unmount. */
export function useJob(id: string | null) {
  const [state, setState] = useState<Polled>({ id: '' })

  useEffect(() => {
    if (!id) return
    let live = true
    let timer: ReturnType<typeof setTimeout> | undefined
    const tick = async () => {
      try {
        const job = await api.jobStatus(id)
        if (!live) return
        setState({ id, job })
        if (shouldPoll(job)) timer = setTimeout(() => void tick(), POLL_MS)
      } catch (e) {
        if (live) setState({ id, error: e instanceof Error ? e.message : 'Could not read the job.' })
      }
    }
    void tick()
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [id])

  const mine = state.id === id
  return {
    job: mine ? state.job ?? null : null,
    error: mine ? state.error ?? null : null,
    /** Replace the job with a fresher copy, e.g. from a cancel call. */
    set: (job: JobState) => setState({ id: job.id, job }),
  }
}
