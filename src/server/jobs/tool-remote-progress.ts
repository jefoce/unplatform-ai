import 'server-only'

import { isNil } from 'lodash-es'

import { isOneOf } from '@/core/guards'
import type { UpaiJob } from '@/core/protocol/upai'
import type { ToolRecord } from '@/core/schemas/tool-record'
import { TOOL_ACTIVE_STATUSES } from '@/core/tools/tool-types'

import { updateTool } from '../repos/tools'

/**
 * Keeps the record write off every poll tick.
 */
export const TOOL_PROGRESS_WRITE_MS = 5_000

export type ToolProgressPatch = Pick<ToolRecord, 'progress' | 'queuePosition' | 'waitingFor'>

/**
 * Protocol progress for a tool record. Null when the job has none.
 */
export function toolProgressPatch(job: UpaiJob): ToolProgressPatch | null {
  const progress = job.progress

  if (isNil(progress)) {
    return null
  }

  return {
    progress: progress.percent,
    queuePosition: progress.queue_position ?? undefined,
    waitingFor: progress.waiting_on ?? undefined,
  }
}

export function progressPatchKey(patch: ToolProgressPatch | null): string {
  if (isNil(patch)) {
    return ''
  }

  return [patch.progress, patch.queuePosition, patch.waitingFor].join('|')
}

interface ProgressDueParams {
  lastAt: number
  now: number
  lastKey: string
  key: string
}

/**
 * Writes on a change, but no faster than the throttle window.
 */
export function isProgressDue(params: ProgressDueParams): boolean {
  const { lastAt, now, lastKey, key } = params

  if (key === lastKey) {
    return false
  }

  return now - lastAt >= TOOL_PROGRESS_WRITE_MS
}

/**
 * Throttled writer that copies poll progress onto an active tool record.
 */
export function createToolProgressWriter(recordId: string): (job: UpaiJob) => void {
  let lastAt = 0
  let lastKey = ''

  return (job) => {
    const patch = toolProgressPatch(job)
    const key = progressPatchKey(patch)
    const now = Date.now()

    if (!isProgressDue({ lastAt, now, lastKey, key })) {
      return
    }

    lastAt = now
    lastKey = key

    if (isNil(patch)) {
      return
    }

    void updateTool(recordId, (current) => {
      if (!isOneOf(TOOL_ACTIVE_STATUSES, current.status)) {
        return null
      }

      return { ...current, ...patch }
    })
  }
}
