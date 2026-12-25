import { isNil } from 'lodash-es'

import { EDIT_VERSION_LABEL } from '@/core/edits/edit-stack-types'
import type { GenerationRecord } from '@/core/schemas/generation-record'
import { graceDelayMs } from '@/core/submit-state'
import type { ToolStatus } from '@/core/tools/tool-types'
import { isFailedEditRun } from '@/core/video-edit/edit-runs'
import type { ToolRunView } from '@/features/tools/tool-run-types'

import { recordError } from '../actions/record-view'

function statusOf(record: GenerationRecord): ToolStatus {
  if (isFailedEditRun(record)) {
    return 'failed'
  }

  if (!isNil(record.download)) {
    return 'saving'
  }

  if (record.status === 'in_progress') {
    return 'running'
  }

  return 'queued'
}

function errorOf(record: GenerationRecord): Error {
  const friendly = recordError(record)

  if (isNil(friendly)) {
    return new Error('Edit failed')
  }

  if (isNil(friendly.hint)) {
    return new Error(friendly.title)
  }

  return new Error(`${friendly.title} ${friendly.hint}`)
}

/**
 * Run row and card overlay for one edit of a video. It shares the shape of a mask edit,
 * the other paid run that writes into an existing item.
 */
export function editRunView(record: GenerationRecord): ToolRunView | null {
  const { attachedTo } = record

  if (isNil(attachedTo)) {
    return null
  }

  const status = statusOf(record)
  const isFailed = status === 'failed'
  const notBefore = record.submit?.notBefore
  let error: Error | null = null

  if (isFailed) {
    error = errorOf(record)
  }

  return {
    id: record.id,
    recordId: attachedTo.recordId,
    itemId: record.id,
    kind: 'mask',
    label: EDIT_VERSION_LABEL,
    status,
    progress: record.progress?.percent ?? null,
    etaSeconds: null,
    waitingFor: null,
    error,
    outcome: null,
    role: 'mask_apply',
    engine: 'builtin',
    source: {
      recordKind: 'video',
      recordId: attachedTo.recordId,
      outputId: attachedTo.versionId,
    },
    inputs: { maskIds: [record.id], invert: false, grow: 0, feather: 0 },
    binding: null,
    provider: record.provider,
    estimatedUsd: record.cost.estimatedUsd,
    size: null,
    isDone: false,
    isFailed,
    isCancelled: false,
    isWaiting: false,
    isInterrupted: false,
    canCancel: graceDelayMs(notBefore) > 0,
    graceNotBefore: notBefore,
  }
}

/** True for the run of a video edit, which has its own Retry and Dismiss. */
export function isVideoEditRun(run: ToolRunView): boolean {
  return run.kind === 'mask' && 'recordKind' in run.source && run.source.recordKind === 'video'
}
