import type { JobState, JobStatus } from '@/api/types'

export const POLL_MS = 1500

const ENDED: JobStatus[] = ['done', 'failed', 'cancelled', 'interrupted', 'not_found']

/** Keep polling only while the job is still running. */
export const shouldPoll = (job: Pick<JobState, 'status'> | null) => !job || !ENDED.includes(job.status)
