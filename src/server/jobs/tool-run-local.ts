import 'server-only'

import { isNil } from 'lodash-es'

import { messageOf } from '@/core/errors'
import { isOneOf } from '@/core/guards'
import { type ToolRecord, type ToolRecordOutput } from '@/core/schemas/tool-record'
import { toolLabelForRole } from '@/core/tools/tool-catalog'
import { toolErrorBody } from '@/core/tools/tool-errors'
import type { ToolOutput } from '@/core/tools/tool-output'
import {
  TOOL_ACTIVE_STATUSES,
  TOOL_CANCELLABLE_STATUSES,
  type ToolCancelledReason,
  toolCancelledReasonOf,
} from '@/core/tools/tool-types'

import { isDemoMode } from '../config/mock-mode'
import { removeTempDir } from '../fs/temp-dir'
import { loadTool, updateTool } from '../repos/tools'
import { toolRunId } from '../tools/common'
import { limiter } from '../tools/tool-local-task'
import { runTempDir, runTempDirPath } from '../tools/tool-run-outputs'
import {
  claimWaitingOrder,
  enqueueWaiting,
  removeWaiting,
  setActiveLabel,
  syncWaiting,
} from '../tools/tool-waiting'
import { runDemoTool } from './tool-demo'
import type { ToolOutcome } from './tool-queue-types'
import { completeSaving, removeRunArtifacts } from './tool-reconcile'
import { localRunnerFor } from './tool-registry'
import { writeRunOutputs } from './tool-run-store'

/**
 * E2E only: the failed card and its retry need a deterministic tool failure.
 */
function e2eFailure(): boolean {
  return process.env.E2E === '1' && process.env.E2E_TOOL_FAIL === '1'
}

export function e2eHoldMs(): number {
  if (process.env.E2E !== '1') {
    return 0
  }

  const value = Number(process.env.E2E_TOOL_RUN_HOLD_MS)

  if (!Number.isFinite(value) || value <= 0) {
    return 0
  }

  return value
}

async function markCancelled(id: string, reason: ToolCancelledReason): Promise<void> {
  await updateTool(id, (record) => {
    if (record.status === 'cancelled' && !isNil(record.reason)) {
      return null
    }

    return {
      ...record,
      status: 'cancelled',
      reason,
      progress: undefined,
      etaSeconds: undefined,
      waitingFor: undefined,
      queuePosition: undefined,
    }
  })
}

interface SaveRunParams {
  id: string
  record: ToolRecord
  outputs: ToolRecordOutput[]
  signal: AbortSignal
}

async function saveRun(params: SaveRunParams): Promise<void> {
  const { id, record, outputs, signal } = params

  const saving = await updateTool(id, (current) => {
    if (!isOneOf(TOOL_ACTIVE_STATUSES, current.status)) {
      return null
    }

    return { ...current, status: 'saving', progress: 100, outputs }
  })

  if (!isNil(saving)) {
    await completeSaving(id)

    return
  }

  if (signal.aborted) {
    await removeRunArtifacts(record)
  }
}

/**
 * Runs one built-in tool job at a time.
 * A run that finds another active one waits in the ordered queue list.
 */
export async function runLocalTool(id: string, signal: AbortSignal): Promise<ToolOutcome> {
  claimWaitingOrder(id)

  const record = await loadTool(id)

  if (isNil(record) || record.engine !== 'builtin') {
    removeWaiting(id)

    return 'done'
  }

  const runId = toolRunId(record)

  await runTempDir(runId)

  if (record.status === 'queued' || record.status === 'waiting') {
    await enqueueWaiting(id)
  }

  try {
    return await limiter.run(async (): Promise<ToolOutcome> => {
      removeWaiting(id)

      const current = await loadTool(id)

      if (isNil(current) || current.engine !== 'builtin') {
        await syncWaiting()

        return 'done'
      }

      if (!isOneOf(TOOL_CANCELLABLE_STATUSES, current.status)) {
        await syncWaiting()

        return 'done'
      }

      setActiveLabel(toolLabelForRole(current.role))
      await syncWaiting()

      const holdMs = e2eHoldMs()

      if (holdMs > 0) {
        // E2E holds a run open so the queue order is observable.
        await new Promise((resolve) => {
          setTimeout(resolve, holdMs)
        })
      }

      try {
        return await runLoaded(id, signal)
      } finally {
        setActiveLabel(null)
        await syncWaiting()
      }
    })
  } finally {
    removeWaiting(id)
    await removeTempDir(runTempDirPath(runId))
  }
}

async function runToolOutputs(record: ToolRecord, signal: AbortSignal): Promise<ToolOutput[]> {
  if (e2eFailure()) {
    throw new Error('E2E tool failure')
  }

  if (isDemoMode()) {
    const demo = await runDemoTool({ record, signal })

    if (!isNil(demo)) {
      return demo
    }
  }

  const runner = localRunnerFor(record.role)

  if (isNil(runner)) {
    throw new Error('The tool role is not supported')
  }

  return runner({ id: record.id, signal })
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
    await markCancelled(id, toolCancelledReasonOf(signal.reason))

    return 'done'
  }

  const running = await updateTool(id, (current) => {
    if (signal.aborted || !isOneOf(TOOL_ACTIVE_STATUSES, current.status)) {
      return null
    }

    return {
      ...current,
      status: 'running',
      startedAt: new Date().toISOString(),
      progress: 0,
      error: undefined,
      outputs: [],
      waitingFor: undefined,
      queuePosition: undefined,
    }
  })

  if (isNil(running)) {
    return 'done'
  }

  try {
    const outputs = await runToolOutputs(running, signal)

    if (signal.aborted) {
      await removeRunArtifacts(running)
      await markCancelled(id, toolCancelledReasonOf(signal.reason))

      return 'done'
    }

    const stored = await writeRunOutputs({ record: running, outputs, signal })

    await saveRun({ id, record: running, outputs: stored, signal })
  } catch (error) {
    if (signal.aborted) {
      await removeRunArtifacts(running)
      await markCancelled(id, toolCancelledReasonOf(signal.reason))

      return 'done'
    }

    await removeRunArtifacts(running)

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
