import 'server-only'

import { isOneOf } from '@/core/guards'
import {
  isRunActive,
  TOOL_ACTIVE_STATUSES,
  type ToolCancelledReason,
  type ToolStatus,
} from '@/core/tools/tool-types'

import { updateTool } from '../repos/tools'

export interface SetStatusParams {
  id: string
  status: ToolStatus
  error?: string
  reason?: ToolCancelledReason
}

export interface MarkToolCancelParams {
  id: string
  reason?: string
}

/**
 * Writes a terminal or intermediate tool status.
 * A terminal status drops the progress, ETA and queue wait.
 */
export async function setStatus(params: SetStatusParams): Promise<void> {
  const { id, status, error, reason } = params

  await updateTool(id, (record) => {
    const next = { ...record, status, error, reason: reason ?? record.reason }

    if (isRunActive(status)) {
      return next
    }

    return {
      ...next,
      progress: undefined,
      etaSeconds: undefined,
      waitingFor: undefined,
      queuePosition: undefined,
    }
  })
}

/**
 * Writes the confirmed cancel once the provider acknowledged and the run settled.
 * Terminal records keep their status. An unconfirmed cancel can resolve to cancelled.
 */
export async function markToolCancelled(params: MarkToolCancelParams): Promise<void> {
  const { id, reason } = params

  await updateTool(id, (record) => {
    if (
      !isOneOf(TOOL_ACTIVE_STATUSES, record.status) &&
      record.status !== 'cancelled' &&
      record.status !== 'cancel_unconfirmed'
    ) {
      return null
    }

    return {
      ...record,
      status: 'cancelled',
      reason: reason ?? record.reason,
      progress: undefined,
      etaSeconds: undefined,
      waitingFor: undefined,
      queuePosition: undefined,
    }
  })
}

/**
 * Writes cancel_unconfirmed when the provider cancel or run settle missed the bound.
 * The record stays out of active lists and never becomes active again.
 */
export async function markToolCancelUnconfirmed(params: MarkToolCancelParams): Promise<void> {
  const { id, reason } = params

  await updateTool(id, (record) => {
    if (!isOneOf(TOOL_ACTIVE_STATUSES, record.status) && record.status !== 'cancel_unconfirmed') {
      return null
    }

    return {
      ...record,
      status: 'cancel_unconfirmed',
      reason: reason ?? record.reason,
      progress: undefined,
      etaSeconds: undefined,
      waitingFor: undefined,
      queuePosition: undefined,
    }
  })
}
