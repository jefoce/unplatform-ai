import { isNil } from 'lodash-es'

import type { GridItemStatus } from '@/core/feed/grid-item'
import { isNonEmptyString, isOneOf } from '@/core/guards'
import { videoRecordAspect } from '@/core/media/aspect'
import { type ProgressPhase, progressPhaseOfRun, progressView } from '@/core/progress'
import { recordFriendlyError } from '@/core/provider-errors'
import type { FriendlyError } from '@/core/provider-errors/types'
import { recordSource } from '@/core/record-source'
import type { GenerationRecord } from '@/core/schemas/generation-record'
import { IMAGE_ACTIVE_STATUSES, type ImageRecord } from '@/core/schemas/image-record'
import {
  imageStatusHelp,
  STATUS_HELP,
  type StatusHelp,
  statusHelpFor,
  statusHelpKey,
  type StatusKey,
} from '@/core/status-help'
import { canStopLocalImage } from '@/core/submit-state'
import { toolFriendlyError } from '@/core/tools/tool-errors'
import { isGenerationActiveStatus } from '@/core/types'
import type { ToolRunView } from '@/features/tools/tool-run-types'
import { type ImageGridItem } from '@/lib/feed/history-item'
import { formatEtaShort } from '@/lib/format'

import { reuseImagePrompt } from '../actions/image-actions'
import { rerunRecord, retryDownload } from '../actions/record-actions'
import { recordError } from '../actions/record-view'
import {
  isDownloadRetryable,
  isGraceRecord,
  statusLabel,
  statusLine,
  statusTone,
  type Tone,
} from './status-tone'

/** Everything the shared status overlay renders for one tile. */
export interface StatusView {
  label: string
  tone: Tone
  help: StatusHelp
  error: FriendlyError | null

  /** Grace window start, present only while cancel is still possible. */
  graceNotBefore?: string
  onCancel?: () => void

  /** True while `onCancel` ends a run on this Mac. */
  canStop?: boolean

  /** Failed card body, empty when the status is not red. */
  line?: string | null

  /** Media aspect when the caller does not pass a box aspect. */
  aspect?: string

  /**
   * Provider progress percent, drawn as a 2 px bar along the card bottom.
   */
  progressPercent?: number

  /**
   * Phase the ring and the bar follow.
   */
  progressPhase?: ProgressPhase

  /** Keeps the grace timer and clock live. */
  isLive?: boolean

  onRetry?: () => void
  onRerun?: () => void

  /**
   * Retry button text when the recovery is not a download.
   */
  retryLabel?: string
}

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

function imageTone(status: GridItemStatus): Tone {
  if (isOneOf(IMAGE_RED_STATUSES, status)) {
    return 'red'
  }

  if (isOneOf(IMAGE_TONE_ACTIVE_STATUSES, status)) {
    return 'accent'
  }

  return 'gray'
}

function imageHelpKey(item: ImageGridItem): StatusKey {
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

/** Video record to a status view, including retry and reuse. */
export function videoStatusView(record: GenerationRecord, onCancel?: () => void): StatusView {
  const help = statusHelpFor({ key: statusHelpKey(record), provider: recordSource(record).kind })
  const friendly = recordError(record)
  const canRetry = isDownloadRetryable(record)
  const phase: ProgressPhase = record.status === 'pending' ? 'waiting' : 'running'
  const progress = progressView({ phase, progress: record.progress?.percent ?? null })

  let graceNotBefore: string | undefined

  if (isGraceRecord(record)) {
    graceNotBefore = record.submit?.notBefore
  }

  let onRetry: (() => void) | undefined

  if (canRetry) {
    onRetry = () => {
      void retryDownload(record.id)
    }
  }

  const progressPercent = progress.kind === 'ring' ? progress.value : undefined

  return {
    label: statusLabel(record),
    tone: statusTone(record),
    help,
    error: friendly,
    line: statusLine(record, friendly),
    graceNotBefore,
    onCancel,
    aspect: videoRecordAspect(record),
    progressPercent,
    progressPhase: phase,
    isLive: isGenerationActiveStatus(record.status),
    onRetry,
    onRerun: () => {
      void rerunRecord(record)
    },
  }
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

function imageProgressOf(item: ImageGridItem): ImageProgress {
  const record = item.source
  // A sent image is stored as saving. A run on this Mac still computes then.
  const isSaving = item.status === 'saving' && isNil(record.runPercent)
  const phase: ProgressPhase = isSaving ? 'saving' : 'running'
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

/**
 * Image item to a status view, with its record or output error translated.
 */
export function imageStatusView(item: ImageGridItem, onCancel?: () => void): StatusView {
  const record = item.source
  const help = imageStatusHelp(imageHelpKey(item), record.provider)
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
    label: help.label,
    tone: imageTone(item.status),
    help,
    error: friendly,
    line: friendly?.hint ?? null,
    graceNotBefore,
    onCancel,
    canStop: !isGrace && canStopLocalImage(record),
    onRerun: () => {
      void reuseImagePrompt(item)
    },
    progressPercent: progress.percent,
    progressPhase: progress.phase,
    isLive: isImageLive(item.status),
  }
}

/**
 * A version-adding tool run draws the same active overlay over the finished media.
 */
export function toolRunStatusView(run: ToolRunView): StatusView {
  const phase = progressPhaseOfRun({ status: run.status, isWaiting: run.isWaiting })
  const progress = progressView({ phase, progress: run.progress })
  const progressPercent = progress.kind === 'ring' ? progress.value : undefined
  let label = run.label

  if (run.status === 'running' && !isNil(run.etaSeconds)) {
    label = `${run.label} · ${formatEtaShort(run.etaSeconds)}`
  }

  return {
    label,
    tone: 'accent',
    help: STATUS_HELP.generating,
    error: null,
    progressPercent,
    progressPhase: phase,
  }
}

interface ToolPlaceholderViewParams {
  run: ToolRunView
  label: string
  onRetry?: () => void
}

/**
 * Ring while the run is active, red card once it fails.
 */
export function toolPlaceholderStatusView(params: ToolPlaceholderViewParams): StatusView {
  const { run, label, onRetry } = params

  if (run.isFailed || run.isInterrupted) {
    const message = run.error?.message ?? STATUS_HELP.failed.label
    const hasRetry = !isNil(onRetry)
    const retryLabel = hasRetry ? 'Retry' : undefined
    const friendly = toolFriendlyError(message)

    return {
      label: STATUS_HELP.failed.label,
      tone: 'red',
      help: STATUS_HELP.failed,
      error: friendly ?? { title: message, kind: 'app', retry: hasRetry, raw: message },
      line: friendly?.hint ?? null,
      onRetry,
      retryLabel,
    }
  }

  return { ...toolRunStatusView(run), label }
}

/**
 * Replaces an active view with the offline label while the endpoint is down.
 */
export function endpointOfflineView(view: StatusView): StatusView {
  return {
    ...view,
    label: STATUS_HELP.endpoint_unreachable.label,
    help: STATUS_HELP.endpoint_unreachable,
    tone: 'gray',
    error: null,
    line: null,
  }
}
