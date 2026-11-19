import 'server-only'

import { isNil } from 'lodash-es'

import { TOOL_LOCAL_PARALLEL } from '@/core/constants'
import { messageOf } from '@/core/errors'

import { loadTool, updateTool } from '../repos/tools'
import { createLimiter } from '../sync/limiter'
import type { ToolOutcome } from './tool-queue'
import { completeSaving } from './tool-reconcile'
import { LOCAL_TOOL_RUNNERS } from './tool-registry'

const limiter = createLimiter('toolLocal', TOOL_LOCAL_PARALLEL)

async function markCancelled(id: string): Promise<void> {
  await updateTool(id, (record) => {
    if (record.status === 'cancelled') {
      return null
    }

    return { ...record, status: 'cancelled', progress: undefined }
  })
}

/**
 * Runs one built-in tool job at a time.
 */
export function runLocalTool(id: string, signal: AbortSignal): Promise<ToolOutcome> {
  return limiter.run(async (): Promise<ToolOutcome> => {
    const record = await loadTool(id)

    if (isNil(record) || record.engine !== 'builtin') {
      return 'done'
    }

    if (record.status === 'saving') {
      await completeSaving(id)

      return 'done'
    }

    const running = await updateTool(id, (current) => {
      return {
        ...current,
        status: 'running',
        progress: 0,
        error: undefined,
        outputs: [],
      }
    })

    if (isNil(running)) {
      return 'done'
    }

    try {
      const outputs = await LOCAL_TOOL_RUNNERS[running.role]({ id: running.id, signal })

      if (signal.aborted) {
        await markCancelled(id)

        return 'done'
      }

      const saving = await updateTool(id, (current) => {
        return { ...current, status: 'saving', progress: 100, outputs }
      })

      if (!isNil(saving)) {
        await completeSaving(id)
      }
    } catch (error) {
      if (signal.aborted) {
        await markCancelled(id)

        return 'done'
      }

      await updateTool(id, (current) => {
        return { ...current, status: 'failed', error: messageOf(error, 'Tool failed') }
      })
    }

    return 'done'
  })
}
