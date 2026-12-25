import 'server-only'

import { compact, isEmpty, isNil, maxBy, minBy } from 'lodash-es'

import { globalState } from '../../global-state'

type CancelJob = () => Promise<boolean>

/** What a job last reported. `queueAhead` is null once it runs. */
interface ImageJobProgress {
  percent: number
  queueAhead: number | null
}

interface ActiveImageJob {
  jobId: string
  recordId: string | undefined
  cancel: CancelJob
  progress?: ImageJobProgress
}

interface ShutdownFlag {
  value: boolean
}

const active = globalState<Map<string, ActiveImageJob>>('customImageJobs', () => {
  return new Map()
})

const registered = globalState<ShutdownFlag>('customImageShutdown', () => {
  return { value: false }
})

export function trackCustomImageJob(job: ActiveImageJob): void {
  active.set(job.jobId, job)
}

/** Stops every job of one record. False when none is running. */
export async function cancelCustomImageJobsOf(recordId: string): Promise<boolean> {
  const jobs = [...active.values()].filter((job) => {
    return job.recordId === recordId
  })

  const results = await Promise.all(
    jobs.map((job) => {
      return job.cancel()
    }),
  )

  return results.some(Boolean)
}

/** Keeps the latest report of a job, for the card of its record. */
export function noteCustomImageProgress(jobId: string, progress: ImageJobProgress): void {
  const job = active.get(jobId)

  if (!isNil(job)) {
    job.progress = progress
  }
}

/**
 * One report for a record with several jobs: the running one, or else the first in the queue.
 * Null when it has none.
 */
export function customImageProgressOf(recordId: string): ImageJobProgress | null {
  const reports = compact(
    [...active.values()].map((job) => {
      if (job.recordId !== recordId) {
        return null
      }

      return job.progress ?? { percent: 0, queueAhead: 0 }
    }),
  )

  if (isEmpty(reports)) {
    return null
  }

  const running = reports.filter((report) => {
    return isNil(report.queueAhead)
  })

  if (isEmpty(running)) {
    return minBy(reports, 'queueAhead') ?? null
  }

  return maxBy(running, 'percent') ?? null
}

export function untrackCustomImageJob(jobId: string): void {
  active.delete(jobId)
}

/** Best effort: a process signal cancels the queued ComfyUI jobs. */
export async function cancelActiveCustomImageJobs(): Promise<void> {
  const jobs = [...active.values()]

  active.clear()

  await Promise.all(
    jobs.map((job) => {
      return job.cancel().catch(() => {})
    }),
  )
}

export function registerCustomImageShutdown(): void {
  if (registered.value) {
    return
  }

  registered.value = true

  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.once(signal, () => {
      void cancelActiveCustomImageJobs()
    })
  }
}
