import { isNil } from 'lodash-es'

import { videoRecordAspect } from '@/core/media/aspect'
import { type ProgressPhase, progressPhaseOfRun, progressView } from '@/core/progress'
import type { FriendlyError } from '@/core/provider-errors/types'
import { recordSource } from '@/core/record-source'
import type { GenerationRecord } from '@/core/schemas/generation-record'
import { STATUS_HELP, type StatusHelp, statusHelpFor } from '@/core/status-help'
import { statusHelpKey } from '@/core/status-help-key'
import { localStatusHelp } from '@/core/status-help-local'
import { toolFriendlyError } from '@/core/tools/tool-errors'
import { isGenerationActiveStatus } from '@/core/types'
import type { ToolRunView } from '@/features/tools/tool-run-types'
import { formatEtaShort } from '@/lib/format'

import { rerunRecord, retryDownload } from '../actions/record-actions'
import { recordError } from '../actions/record-view'
import {
  isCustomActiveRecord,
  isDownloadRetryable,
  isGraceRecord,
  isLocalRecord,
  percentLabelOf,
  statusLabel,
  statusLine,
  statusTone,
  type Tone,
} from './status-tone'

/** Everything the shared status overlay renders for one tile. */
export interface StatusView {
  label: string

  /** Label without its percent, for cards that follow the live percent. */
  percentLabel?: string

  /** True for a run of the MLX engine on this Mac. */
  isLocal?: boolean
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

/** Video record to a status view, including retry and reuse. */
export function videoStatusView(record: GenerationRecord, onCancel?: () => void): StatusView {
  const helpKey = statusHelpKey(record)
  const baseHelp = statusHelpFor({ key: helpKey, provider: recordSource(record).kind })
  const isLocal = isLocalRecord(record)
  const help = localStatusHelp(baseHelp, { key: helpKey, isLocal })
  const friendly = recordError(record)
  const canRetry = isDownloadRetryable(record)
  const phase: ProgressPhase = record.status === 'pending' ? 'waiting' : 'running'
  const isActive = isGenerationActiveStatus(record.status)
  const percent = isActive ? record.progress?.percent : null
  const progress = progressView({ phase, progress: percent ?? null })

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
    percentLabel: percentLabelOf(record),
    isLocal,
    canStop: isLocal && isCustomActiveRecord(record),
    tone: statusTone(record),
    help,
    error: friendly,
    line: statusLine(record, friendly),
    graceNotBefore,
    onCancel,
    aspect: videoRecordAspect(record),
    progressPercent,
    progressPhase: phase,
    isLive: isActive,
    onRetry,
    onRerun: () => {
      void rerunRecord(record)
    },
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
  const key = 'endpoint_unreachable'
  const help = localStatusHelp(STATUS_HELP[key], { key, isLocal: view.isLocal === true })

  return {
    ...view,
    label: help.label,
    percentLabel: undefined,
    help,
    tone: 'gray',
    error: null,
    line: null,
  }
}
