import 'server-only'

import { isNil } from 'lodash-es'

import { TOOL_LOCAL_PARALLEL } from '@/core/constants'
import { messageOf } from '@/core/errors'
import { isOneOf } from '@/core/guards'
import { toolLabelForRole } from '@/core/tools/tool-catalog'
import { toolErrorBody } from '@/core/tools/tool-errors'
import { TOOL_ACTIVE_STATUSES } from '@/core/tools/tool-types'

import { globalState } from '../global-state'
import { loadTool, updateTool } from '../repos/tools'
import { createLimiter } from '../sync/limiter'
import type { ToolOutcome } from './tool-queue'
import { completeSaving } from './tool-reconcile'
import { LOCAL_TOOL_RUNNERS } from './tool-registry'

const limiter = createLimiter('toolLocal', TOOL_LOCAL_PARALLEL)

interface LocalQueueState {
  activeLabel: string | null
  queued: number
}

const queueState = globalState<LocalQueueState>('toolLocalQueue', () => {
  return { activeLabel: null, queued: 0 }
})

async function markCancelled(id: string): Promise<void> {
  await updateTool(id, (record) => {
    if (record.status === 'cancelled') {
      return null
    }

    return { ...record, status: 'cancelled', progress: undefined }
  })
}

async function markWaiting(id: string): Promise<void> {
  const label = queueState.activeLabel

  await updateTool(id, (record) => {
    if (record.status !== 'queued') {
      return null
    }

    return { ...record, status: 'waiting', waitingFor: label ?? undefined }
  })
}

/**
 * Runs one built-in tool job at a time.
 * A run that finds another active one waits with the running tool's label.
 */
export async function runLocalTool(id: string, signal: AbortSignal): Promise<ToolOutcome> {
  const record = await loadTool(id)

  if (isNil(record) || record.engine !== 'builtin') {
    return 'done'
  }

  queueState.queued += 1

  if (isNil(queueState.activeLabel)) {
    queueState.activeLabel = toolLabelForRole(record.role)
  }

  try {
    if (queueState.queued > 1) {
      await markWaiting(id)
    }

    return await limiter.run(async (): Promise<ToolOutcome> => {
      const current = await loadTool(id)

      if (isNil(current) || current.engine !== 'builtin') {
        return 'done'
      }

      queueState.activeLabel = toolLabelForRole(current.role)

      try {
        return await runLoaded(id, signal)
      } finally {
        queueState.activeLabel = null
      }
    })
  } finally {
    queueState.queued -= 1
  }
}

async function runLoaded(id: string, signal: AbortSignal): Promise<ToolOutcome> {
  const record = await loadTool(id)

  if (isNil(record) || record.engine !== 'builtin') {
    return 'done'
  }

  if (record.status === 'saving') {
    await completeSaving(id)

    return 'done'
  }

  if (signal.aborted) {
    await markCancelled(id)

    return 'done'
  }

  const running = await updateTool(id, (current) => {
    if (signal.aborted || !isOneOf(TOOL_ACTIVE_STATUSES, current.status)) {
      return null
    }

    return {
      ...current,
      status: 'running',
      progress: 0,
      error: undefined,
      outputs: [],
      waitingFor: undefined,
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
      if (!isOneOf(TOOL_ACTIVE_STATUSES, current.status)) {
        return null
      }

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
      if (!isOneOf(TOOL_ACTIVE_STATUSES, current.status)) {
        return null
      }

      return {
        ...current,
        status: 'failed',
        error: toolErrorBody(error) ?? messageOf(error, 'Tool failed'),
      }
    })
  }

  return 'done'
}
