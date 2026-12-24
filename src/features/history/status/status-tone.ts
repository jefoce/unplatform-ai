import { isNil } from 'lodash-es'

import { isDownloadFailure } from '@/core/download-failure'
import { isNonEmptyString } from '@/core/guards'
import type { FriendlyError } from '@/core/provider-errors/types'
import type { GenerationRecord, JobStatus } from '@/core/schemas/generation-record'
import { STATUS_HELP, type StatusKey } from '@/core/status-help'
import { statusHelpKey } from '@/core/status-help-key'
import { localStatusHelp } from '@/core/status-help-local'
import { isLocalPreset } from '@/core/submit-state'
import { isGenerationActiveStatus } from '@/core/types'

export const TONE_NAMES = ['accent', 'gray', 'red'] as const

export type Tone = (typeof TONE_NAMES)[number]

const TONES: Record<JobStatus, Tone> = {
  submitting: 'gray',
  pending: 'gray',
  in_progress: 'accent',
  completed: 'gray',
  failed: 'red',
  cancelled: 'red',
  expired: 'red',
  unknown: 'gray',
}

export const TONE_TEXT: Record<Tone, string> = {
  accent: 'text-[var(--status-active)]',
  gray: 'text-[var(--status-waiting)]',
  // The danger red reads 4.15:1 on the solid pill, the soft red reads 6.62:1.
  red: 'text-[var(--color-warn)]',
}

export const PILL_CLASSES =
  'inline-flex h-8 max-w-full items-center gap-0 whitespace-nowrap rounded-full bg-solid-pill px-2 text-xs font-semibold shadow-pill @min-[240px]:h-9 @min-[240px]:gap-2 @min-[240px]:px-3 @min-[240px]:text-sm'

/** Visually hidden but measurable, and read by screen readers. */
export const PILL_LABEL_CLASSES = 'sr-only @max-[239px]:sr-only'

export const PILL_LABEL_SHOWN_CLASSES = 'not-sr-only min-w-0 truncate'

const CANCELLED_TEXT = 'Not sent, not charged.'

/** True for a run of the MLX engine on this Mac. */
export function isLocalRecord(record: GenerationRecord): boolean {
  return isLocalPreset(record.input.presetId)
}

export function queueLabel(ahead: number | null | undefined): string {
  if (isNil(ahead)) {
    return 'In queue'
  }

  return `In queue, ${ahead} ahead`
}

function baseLabel(record: GenerationRecord, key: StatusKey): string {
  const queuePosition = record.progress?.queuePosition

  if (key === 'queued_n') {
    return queueLabel(queuePosition)
  }

  if (key === 'unknown') {
    return 'Unknown'
  }

  return localStatusHelp(STATUS_HELP[key], { key, isLocal: isLocalRecord(record) }).label
}

const WAITING_KEYS: readonly StatusKey[] = [
  'queued_n',
  'waiting_comfyui',
  'endpoint_unreachable',
  'engine_update_failed',
]

function isWaitingKey(key: StatusKey): boolean {
  return WAITING_KEYS.includes(key)
}

/** A label with its percent. Zero says nothing yet. */
export function labelWithPercent(label: string, percent: number | null | undefined): string {
  if (isNil(percent) || percent <= 0) {
    return label
  }

  return `${label} ${Math.round(percent)}%`
}

/** The label a live percent is added to, or undefined while nothing is counted. */
export function percentLabelOf(record: GenerationRecord): string | undefined {
  const key = statusHelpKey(record)

  // How far a run got says nothing once it has ended.
  if (isWaitingKey(key) || !isGenerationActiveStatus(record.status)) {
    return undefined
  }

  return baseLabel(record, key)
}

export function statusLabel(record: GenerationRecord): string {
  const label = percentLabelOf(record)
  const submitProgress = record.submit?.stage === 'uploading' ? record.submit.progress : undefined
  const progress = record.progress?.percent ?? submitProgress

  if (isNil(label)) {
    return baseLabel(record, statusHelpKey(record))
  }

  return labelWithPercent(label, progress)
}

/** Gray while a submit stage or download is running, otherwise the status tone. */
export function statusTone(record: GenerationRecord): Tone {
  if (!isNil(record.submit?.stage)) {
    return 'gray'
  }

  if (record.download) {
    return 'gray'
  }

  return TONES[record.status]
}

/** Friendly hint, else the cancelled note. */
export function statusLine(
  record: GenerationRecord,
  friendly: FriendlyError | null,
): string | null {
  if (!isNil(friendly) && !isNil(friendly.hint)) {
    return friendly.hint
  }

  if (record.status === 'cancelled') {
    // Its card already says so.
    if (isLocalRecord(record)) {
      return null
    }

    return CANCELLED_TEXT
  }

  return null
}

/** True while a submit is inside its cancel grace window. */
export function isGraceRecord(record: GenerationRecord): boolean {
  return record.status === 'submitting' && record.submit?.stage === 'grace'
}

/** Failed copy or dropped job, still with a provider job and an unexpired link. */
export function isDownloadRetryable(record: GenerationRecord): boolean {
  const expiresAt = record.job?.expiresAt
  const isRetryable = record.status === 'failed' || record.status === 'expired'

  if (!isRetryable || !isNil(record.output)) {
    return false
  }

  if (record.status === 'failed' && !isDownloadFailure(record)) {
    return false
  }

  if (!isNonEmptyString(record.job?.id)) {
    return false
  }

  return isNil(expiresAt) || Date.now() <= expiresAt
}

/** A custom job past the grace window, cancellable through the endpoint. */
export function isCustomActiveRecord(record: GenerationRecord): boolean {
  return (
    record.provider === 'custom' &&
    isGenerationActiveStatus(record.status) &&
    isNil(record.download) &&
    !isGraceRecord(record)
  )
}

/** A ComfyUI job is stopped from a menu. A run on this Mac has Cancel on its card. */
export function hasStopMenu(record: GenerationRecord): boolean {
  return isCustomActiveRecord(record) && !isLocalRecord(record)
}
