import 'server-only'

import { isRunActive, type ToolCancelledReason, type ToolStatus } from '@/core/tools/tool-types'

import { updateTool } from '../repos/tools'

export interface SetStatusParams {
  id: string
  status: ToolStatus
  error?: string
  reason?: ToolCancelledReason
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
