import 'server-only'

import { isEmpty, isNil } from 'lodash-es'

import { MOCK_GENERATE_MS, MOCK_QUEUE_MS } from '@/core/constants'
import type { DemoTimeline } from '@/core/schemas/demo-fixtures'

const SLOW_FACTOR = 10

export interface MockTimelineJob {
  prompt: string
  timeline: DemoTimeline | null
}

export interface PercentParams {
  job: MockTimelineJob
  elapsed: number
  finish: number
}

/**
 * Time a fixture job sits in the queue before it runs.
 */
export function waitedMs(job: MockTimelineJob): number {
  return job.timeline?.pendingMs ?? MOCK_QUEUE_MS
}

/**
 * Total queue plus run time, measured from the start.
 */
export function finishOf(job: MockTimelineJob): number {
  if (!isNil(job.timeline)) {
    return job.timeline.pendingMs + job.timeline.runningMs
  }

  if (job.prompt.includes('[fail]')) {
    return MOCK_QUEUE_MS + Math.floor(MOCK_GENERATE_MS / 2)
  }

  if (job.prompt.includes('[slow]')) {
    return MOCK_QUEUE_MS + MOCK_GENERATE_MS * SLOW_FACTOR
  }

  return MOCK_QUEUE_MS + MOCK_GENERATE_MS
}

/**
 * Progress percent for the elapsed time, capped below done.
 */
export function percentAt(params: PercentParams): number {
  const { job, elapsed, finish } = params
  const pending = waitedMs(job)
  const span = Math.max(finish - pending, 1)
  const ratio = Math.min(1, Math.max(0, (elapsed - pending) / span))
  const steps = job.timeline?.progressSteps

  if (!isNil(steps) && !isEmpty(steps)) {
    const index = Math.min(steps.length - 1, Math.floor(ratio * steps.length))
    const step = steps[index] ?? 99

    return Math.min(99, Math.max(0, step))
  }

  return Math.min(99, Math.max(0, Math.floor(ratio * 99)))
}
