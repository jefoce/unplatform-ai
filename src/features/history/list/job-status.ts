import { isNil } from 'lodash-es'

import type { GenerationRecord, JobStatus } from '@/core/schemas/generation-record'
import {
  type ImageRecord,
  type ImageRecordStatus,
  isImageActiveStatus,
} from '@/core/schemas/image-record'
import { STATUS_HELP } from '@/core/status-help'
import { statusHelpKey } from '@/core/status-help-key'
import { localStatusHelp } from '@/core/status-help-local'
import { isLocalPreset } from '@/core/submit-state'
import { isRunActive, TOOL_STOPPED_MESSAGE, type ToolStatus } from '@/core/tools/tool-types'
import type { ToolRunView } from '@/features/tools/tool-run-types'
import { formatEtaShort } from '@/lib/format'

import type { JobGroup } from './job-types'

const TOOL_STATUS_TEXT = {
  queued: 'Queued',
  running: 'Running',
  waiting: 'Waiting',
  downloading: 'Downloading',
  saving: 'Saving',
  completed: 'Completed',
  failed: 'Failed',
  cancelled: 'Cancelled',
  cancel_unconfirmed: 'Cancel not confirmed',
  unknown: 'Unknown',
} satisfies Record<ToolStatus, string>

const IMAGE_STATUS_TEXT = {
  submitting: 'Processing',
  saving: 'Saving',
  completed: 'Completed',
  partial: 'Failed',
  failed: 'Failed',
  cancelled: 'Cancelled',
  unknown: 'Unknown',
} satisfies Record<ImageRecordStatus, string>

export function videoGroup(status: JobStatus, isLocal: boolean): JobGroup | null {
  // This Mac runs one job at a time, so one that is about to be sent waits like the others.
  if (status === 'pending' || (isLocal && status === 'submitting')) {
    return 'waiting'
  }

  if (status === 'submitting' || status === 'in_progress') {
    return 'running'
  }

  return null
}

export function imageGroup(status: ImageRecordStatus, isQueued: boolean): JobGroup | null {
  if (isQueued) {
    return 'waiting'
  }

  if (isImageActiveStatus(status)) {
    return 'running'
  }

  return null
}

export function toolGroup(view: ToolRunView): JobGroup | null {
  // An interrupted run is not active, so it sits outside Running with the rest.
  if (view.isInterrupted) {
    return 'waiting'
  }

  if (!isRunActive(view.status)) {
    return null
  }

  if (view.status === 'queued' || view.status === 'waiting') {
    return 'waiting'
  }

  return 'running'
}

export function videoStatusText(record: GenerationRecord): string {
  const key = statusHelpKey(record)

  if (key === 'queued_n') {
    return 'In queue'
  }

  if (key === 'unknown') {
    return 'Unknown'
  }

  return localStatusHelp(STATUS_HELP[key], { key, isLocal: isLocalPreset(record.input.presetId) })
    .label
}

export function imageStatusText(record: ImageRecord): string {
  if (!isNil(record.queueAhead)) {
    return 'In queue'
  }

  // Stored as saving from the moment it is sent, while a run on this Mac still computes.
  if (!isNil(record.runPercent)) {
    return 'Generating'
  }

  return IMAGE_STATUS_TEXT[record.status]
}

export function toolStatusText(view: ToolRunView): string {
  if (view.isInterrupted) {
    return TOOL_STOPPED_MESSAGE
  }

  if (!view.isWaiting) {
    if (view.status === 'running' && !isNil(view.etaSeconds)) {
      return `${TOOL_STATUS_TEXT.running} · ${formatEtaShort(view.etaSeconds)}`
    }

    return TOOL_STATUS_TEXT[view.status]
  }

  if (isNil(view.waitingFor)) {
    return 'Waiting'
  }

  return `Waiting for ${view.waitingFor}`
}

export function ordinalOf(value: number): string {
  const mod100 = value % 100

  if (mod100 >= 11 && mod100 <= 13) {
    return `${String(value)}th`
  }

  const last = value % 10

  if (last === 1) {
    return `${String(value)}st`
  }

  if (last === 2) {
    return `${String(value)}nd`
  }

  if (last === 3) {
    return `${String(value)}rd`
  }

  return `${String(value)}th`
}
