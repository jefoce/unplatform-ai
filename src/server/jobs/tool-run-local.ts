import 'server-only'

import path from 'node:path'

import { isNil, last } from 'lodash-es'

import { TOOL_LOCAL_PARALLEL } from '@/core/constants'
import { messageOf } from '@/core/errors'
import { isOneOf } from '@/core/guards'
import { isRecordSource, type ToolOutput, type ToolRecord } from '@/core/schemas/tool-record'
import { toolLabelForRole } from '@/core/tools/tool-catalog'
import { toolErrorBody } from '@/core/tools/tool-errors'
import type { ToolOutput as RunOutput } from '@/core/tools/tool-output'
import { TOOL_ACTIVE_STATUSES, TOOL_CANCELLABLE_STATUSES } from '@/core/tools/tool-types'

import { isDemoMode } from '../config/mock-mode'
import { removeEditVersionFiles } from '../edits/edit-files'
import { syncRecordEditSummary } from '../edits/record-summary'
import { STORAGE_TMP_DIR } from '../paths'
import { deleteEditStack, readEditStack, saveEditStack } from '../repos/edit-stacks'
import { loadTool, updateTool } from '../repos/tools'
import { createLimiter } from '../sync/limiter'
import { withLock } from '../sync/lock'
import { removeTempDir } from '../tools/video/frames'
import { runDemoTool } from './tool-demo'
import type { ToolOutcome } from './tool-queue'
import { completeSaving } from './tool-reconcile'
import { LOCAL_TOOL_RUNNERS } from './tool-registry'
import { writeRunOutputs } from './tool-run-outputs'
import {
  claimWaitingOrder,
  enqueueWaiting,
  removeWaiting,
  setActiveLabel,
  syncWaiting,
} from './tool-waiting'

const limiter = createLimiter('toolLocal', TOOL_LOCAL_PARALLEL)

/**
 * Runs model work on the one local tool queue, so a preview never
 * competes with a queued tool.
 */
export function runLocalToolTask<T>(task: () => Promise<T>, label: string): Promise<T> {
  return limiter.run(async () => {
    setActiveLabel(label)
    await syncWaiting()

    try {
      return await task()
    } finally {
      setActiveLabel(null)
      await syncWaiting()
    }
  })
}

interface LocalPreviewParams<T> {
  label: string
  signal: AbortSignal | undefined
  task: () => Promise<T>
}

/**
 * Runs one tool preview on the local queue, so it waits for a running job.
 * A preview cancelled before its turn never reaches the shared engine child.
 */
export function runLocalToolPreview<T>(params: LocalPreviewParams<T>): Promise<T> {
  const { label, signal, task } = params

  if (!isNil(signal) && signal.aborted) {
    return Promise.reject(signal.reason)
  }

  return runLocalToolTask(() => {
    if (!isNil(signal)) {
      signal.throwIfAborted()
    }

    return task()
  }, label)
}

async function markCancelled(id: string): Promise<void> {
  await updateTool(id, (record) => {
    if (record.status === 'cancelled') {
      return null
    }

    return {
      ...record,
      status: 'cancelled',
      progress: undefined,
      waitingFor: undefined,
      queuePosition: undefined,
    }
  })
}

/**
 * Drops the versions a failed or cancelled run wrote, then its scratch dir.
 */
async function removeRunArtifacts(record: ToolRecord): Promise<void> {
  await removeTempDir(path.join(STORAGE_TMP_DIR, record.id))

  if (!isRecordSource(record.source)) {
    return
  }

  const recordId = record.source.recordId

  const removed = await withLock(recordId, async () => {
    const stack = await readEditStack(recordId)

    if (isNil(stack)) {
      return []
    }

    const dropped = stack.versions.filter((version) => {
      return version.toolId === record.id
    })

    if (dropped.length === 0) {
      return []
    }

    const kept = stack.versions.filter((version) => {
      return version.toolId !== record.id
    })

    if (kept.length === 0) {
      await deleteEditStack(recordId)

      return dropped
    }

    const isCoverKept = kept.some((version) => {
      return version.id === stack.coverId
    })

    const lastVersion = last(kept)
    let coverId = stack.coverId

    if (!isCoverKept && !isNil(lastVersion)) {
      coverId = lastVersion.id
    }

    await saveEditStack({ recordId, coverId, versions: kept })

    return dropped
  })

  for (const version of removed) {
    await removeEditVersionFiles(recordId, version)
  }

  if (removed.length > 0) {
    await syncRecordEditSummary(recordId)
  }
}

interface SaveRunParams {
  id: string
  record: ToolRecord
  outputs: ToolOutput[]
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
    return 'done'
  }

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

      try {
        return await runLoaded(id, signal)
      } finally {
        setActiveLabel(null)
        await syncWaiting()
      }
    })
  } finally {
    removeWaiting(id)
  }
}

async function runToolOutputs(record: ToolRecord, signal: AbortSignal): Promise<RunOutput[]> {
  if (isDemoMode()) {
    const demo = await runDemoTool({ record, signal })

    if (!isNil(demo)) {
      return demo
    }
  }

  return LOCAL_TOOL_RUNNERS[record.role]({ id: record.id, signal })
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
      await markCancelled(id)

      return 'done'
    }

    const stored = await writeRunOutputs({ record: running, outputs })

    await saveRun({ id, record: running, outputs: stored, signal })
  } catch (error) {
    if (signal.aborted) {
      await removeRunArtifacts(running)
      await markCancelled(id)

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
