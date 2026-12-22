import { isNil } from 'lodash-es'

import { isOneOf } from '@/core/guards'
import {
  TOOL_APP_CLOSED_REASON,
  TOOL_CANCEL_UNCONFIRMED_MESSAGE,
  TOOL_CANCELLABLE_STATUSES,
  TOOL_SOURCE_DELETED_MESSAGE,
  TOOL_SOURCE_DELETED_REASON,
  TOOL_STOPPED_MESSAGE,
  toolErrorText,
  type ToolStatus,
} from '@/core/tools/tool-types'

import { runtimeOf } from './tool-run-runtime'
import type { ToolRunEntry, ToolRunMeta, ToolRunView } from './tool-run-types'

interface ViewParams {
  id: string
  meta: ToolRunMeta
  entry: ToolRunEntry
}

export function statusOf(entry: ToolRunEntry): ToolStatus {
  if (!isNil(entry.record)) {
    return entry.record.status
  }

  if (isNil(entry.error)) {
    return 'queued'
  }

  return 'failed'
}

function errorOfView(entry: ToolRunEntry, status: ToolStatus): Error | null {
  if (!isNil(entry.error)) {
    return entry.error
  }

  if (status === 'cancel_unconfirmed') {
    return new Error(TOOL_CANCEL_UNCONFIRMED_MESSAGE)
  }

  if (status === 'cancelled') {
    if (entry.record?.reason === TOOL_APP_CLOSED_REASON) {
      return new Error(TOOL_STOPPED_MESSAGE)
    }

    if (entry.record?.reason === TOOL_SOURCE_DELETED_REASON) {
      return new Error(TOOL_SOURCE_DELETED_MESSAGE)
    }

    return null
  }

  if (status !== 'failed') {
    return null
  }

  return new Error(toolErrorText(entry.record?.error))
}

export function viewOf(params: ViewParams): ToolRunView {
  const { id, meta, entry } = params
  const status = statusOf(entry)
  const record = entry.record
  const { progress, etaSeconds, waitingFor, outcome } = runtimeOf(record)
  const error = errorOfView(entry, status)
  const isInterrupted = status === 'cancelled' && record?.reason === TOOL_APP_CLOSED_REASON

  return {
    id,
    recordId: meta.recordId,
    itemId: meta.itemId,
    kind: meta.kind,
    label: meta.label,
    status,
    progress,
    etaSeconds,
    waitingFor,
    error,
    outcome,
    role: meta.body.role,
    engine: meta.body.engine,
    source: meta.body.source,
    inputs: meta.body.inputs,
    binding: meta.body.binding ?? null,
    provider: meta.body.binding?.provider ?? null,
    estimatedUsd: record?.cost.estimatedUsd ?? null,
    size: null,
    isDone: entry.isDone,
    isFailed: !isNil(error),
    isCancelled: status === 'cancelled',
    isWaiting: status === 'waiting',
    isInterrupted,
    canCancel: isOneOf(TOOL_CANCELLABLE_STATUSES, status),
  }
}
