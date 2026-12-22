import 'server-only'

import { isNil, max } from 'lodash-es'

import { globalState } from '../../global-state'

type CancelJob = () => Promise<boolean>

interface ActiveImageJob {
  jobId: string
  recordId: string | undefined
  cancel: CancelJob
  percent?: number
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

/** Latest percent a job reported, for the card of its record. */
export function noteCustomImagePercent(jobId: string, percent: number): void {
  const job = active.get(jobId)

  if (!isNil(job)) {
    job.percent = percent
  }
}

/** Null when the record has no running job. */
export function customImagePercentOf(recordId: string): number | null {
  const percents = [...active.values()].flatMap((job) => {
    if (job.recordId !== recordId) {
      return []
    }

    return [job.percent ?? 0]
  })

  return max(percents) ?? null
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
