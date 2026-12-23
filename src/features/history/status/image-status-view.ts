import { isNil } from 'lodash-es'

import type { GridItemStatus } from '@/core/feed/grid-item'
import { isNonEmptyString, isOneOf } from '@/core/guards'
import { type ProgressPhase, progressView } from '@/core/progress'
import { recordFriendlyError } from '@/core/provider-errors'
import type { FriendlyError } from '@/core/provider-errors/types'
import { IMAGE_ACTIVE_STATUSES, type ImageRecord } from '@/core/schemas/image-record'
import { imageStatusHelp, type StatusHelp, type StatusKey } from '@/core/status-help'
import { localStatusHelp } from '@/core/status-help-local'
import { canStopLocalImage, isLocalPreset } from '@/core/submit-state'
import { type ImageGridItem } from '@/lib/feed/history-item'

import { reuseImagePrompt } from '../actions/image-actions'
import { labelWithPercent, queueLabel, type Tone } from './status-tone'
import type { StatusView } from './status-view'

const IMAGE_HELP_KEYS: Record<GridItemStatus, StatusKey> = {
  pending: 'pending',
  in_progress: 'generating',
  completed: 'completed',
  submitting: 'processing',
  saving: 'generating',
  partial: 'failed',
  failed: 'failed',
  cancelled: 'cancelled',
  expired: 'expired',
  unknown: 'unknown',
}

const IMAGE_RED_STATUSES: readonly GridItemStatus[] = ['partial', 'failed', 'cancelled', 'expired']
const IMAGE_TONE_ACTIVE_STATUSES: readonly GridItemStatus[] = ['in_progress', 'saving']

function imageTone(item: ImageGridItem): Tone {
  const { status } = item

  if (isQueuedImage(item)) {
    return 'gray'
  }

  if (isOneOf(IMAGE_RED_STATUSES, status)) {
    return 'red'
  }

  if (isOneOf(IMAGE_TONE_ACTIVE_STATUSES, status)) {
    return 'accent'
  }

  return 'gray'
}

/** Saved images of the same run are done, whatever the others wait for. */
function isQueuedImage(item: ImageGridItem): boolean {
  return !isNil(item.source.queueAhead) && isImageLive(item.status)
}

function imageHelpKey(item: ImageGridItem): StatusKey {
  if (isQueuedImage(item)) {
    return 'queued_n'
  }

  const stage = item.source.submit?.stage

  if (stage === 'uploading' || stage === 'sending') {
    return stage
  }

  return IMAGE_HELP_KEYS[item.status]
}

function imageRawError(item: ImageGridItem): string | null {
  if (item.output?.status === 'failed') {
    return item.output.error
  }

  return item.source.error ?? null
}

interface ImageFriendlyErrorParams {
  record: ImageRecord
  raw: string
  httpCode?: number
}

function imageFriendlyError(params: ImageFriendlyErrorParams): FriendlyError {
  const { record, raw, httpCode } = params

  return recordFriendlyError({
    kind: 'image',
    presetId: record.input.presetId,
    provider: record.provider,
    raw,
    httpCode,
  })
}

/**
 * Failed outputs carry their own provider status, a record error uses the record's.
 */
function imageErrorStatus(item: ImageGridItem): number | undefined {
  if (item.output?.status === 'failed') {
    return item.output.errorStatus
  }

  return item.source.errorStatus
}

interface ImageProgress {
  phase: ProgressPhase
  percent: number | undefined
}

/** A sent image is stored as saving. A run on this Mac still waits or computes then. */
function imagePhaseOf(item: ImageGridItem): ProgressPhase {
  const { queueAhead, runPercent } = item.source

  if (isQueuedImage(item)) {
    return 'waiting'
  }

  if (item.status === 'saving' && isNil(runPercent) && isNil(queueAhead)) {
    return 'saving'
  }

  return 'running'
}

function imageProgressOf(item: ImageGridItem): ImageProgress {
  const record = item.source
  const phase = imagePhaseOf(item)
  let percent = record.runPercent

  if (record.submit?.stage === 'uploading') {
    percent = record.submit.progress
  }

  const progress = progressView({ phase, progress: percent ?? null })
  const visiblePercent = progress.kind === 'ring' ? progress.value : undefined

  return { phase, percent: visiblePercent }
}

function isImageLive(status: GridItemStatus): boolean {
  return isOneOf(IMAGE_ACTIVE_STATUSES, status)
}

function imageHelp(item: ImageGridItem): StatusHelp {
  const { provider, input } = item.source
  const key = imageHelpKey(item)

  return localStatusHelp(imageStatusHelp(key, provider), {
    key,
    isLocal: isLocalPreset(input.presetId),
  })
}

function imageLabel(item: ImageGridItem, help: StatusHelp): string {
  if (isQueuedImage(item)) {
    return queueLabel(item.source.queueAhead)
  }

  // Only a run on this Mac reports how far it is.
  return labelWithPercent(help.label, item.source.runPercent)
}

/**
 * Image item to a status view, with its record or output error translated.
 */
export function imageStatusView(item: ImageGridItem, onCancel?: () => void): StatusView {
  const record = item.source
  const help = imageHelp(item)
  const raw = imageRawError(item)
  const isGrace = item.status === 'submitting' && record.submit?.stage === 'grace'
  const progress = imageProgressOf(item)

  let friendly: FriendlyError | null = null

  if (isNonEmptyString(raw)) {
    friendly = imageFriendlyError({ record, raw, httpCode: imageErrorStatus(item) })
  }

  let graceNotBefore: string | undefined

  if (isGrace) {
    graceNotBefore = record.submit?.notBefore
  }

  return {
    label: imageLabel(item, help),
    tone: imageTone(item),
    help,
    error: friendly,
    line: friendly?.hint ?? null,
    graceNotBefore,
    onCancel,
    isLocal: isLocalPreset(record.input.presetId),
    canStop: !isGrace && canStopLocalImage(record),
    onRerun: () => {
      void reuseImagePrompt(item)
    },
    progressPercent: progress.percent,
    progressPhase: progress.phase,
    isLive: isImageLive(item.status),
  }
}
