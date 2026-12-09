import 'server-only'

import { isNil } from 'lodash-es'

import type { ToolCancelledReason, ToolStatus } from '@/core/tools/tool-types'

import { updateTool } from '../repos/tools'

export interface SetStatusParams {
  id: string
  status: ToolStatus
  error?: string
  reason?: ToolCancelledReason
}

/**
 * Writes a terminal or intermediate tool status.
 * A missing reason keeps the one the queue already stored.
 */
export async function setStatus(params: SetStatusParams): Promise<void> {
  const { id, status, error, reason } = params

  await updateTool(id, (record) => {
    if (isNil(reason)) {
      return { ...record, status, error }
    }

    return { ...record, status, error, reason }
  })
}
