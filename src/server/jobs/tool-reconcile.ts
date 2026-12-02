import 'server-only'

import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'

import { isOneOf } from '@/core/guards'
import type { ToolRecord } from '@/core/schemas/tool-record'
import { TOOL_APP_CLOSED_REASON, TOOL_STOPPED_MESSAGE } from '@/core/tools/tool-types'

import { getTool, listTools, updateTool } from '../repos/tools'
import { createToolItem } from './tool-new-item'
import { startTool } from './tool-queue'

export type ToolRestartAction = 'start' | 'cancel' | 'resume' | 'recheck' | 'fail' | 'none'

/**
 * Statuses a builtin run could not survive a quit from.
 */
const BOOT_CANCELLED_STATUSES = ['queued', 'waiting', 'running'] as const

/**
 * What boot must do with a record left behind by the last process.
 * A builtin run lost its worker, so it stops instead of resuming.
 */
export function restartActionOf(record: ToolRecord): ToolRestartAction {
  if (record.status === 'saving') {
    return 'recheck'
  }

  if (record.engine === 'builtin') {
    if (isOneOf(BOOT_CANCELLED_STATUSES, record.status)) {
      return 'cancel'
    }

    return 'none'
  }

  if (record.status === 'queued' || record.status === 'waiting') {
    return 'start'
  }

  if (record.status !== 'running') {
    return 'none'
  }

  // A custom job without a session id never recorded its submit, so resuming submits twice.
  if (isNil(record.sessionId)) {
    return 'fail'
  }

  return 'resume'
}

function isRemoteFile(file: string): boolean {
  return file.startsWith('http://') || file.startsWith('https://')
}

async function isPresent(file: string): Promise<boolean> {
  if (isRemoteFile(file)) {
    return true
  }

  return fs.stat(file).then(
    () => {
      return true
    },
    () => {
      return false
    },
  )
}

async function missingOutput(record: ToolRecord): Promise<string | null> {
  if (record.outputs.length === 0) {
    return 'no output'
  }

  for (const output of record.outputs) {
    const hasFile = await isPresent(output.file)

    if (!hasFile) {
      return path.basename(output.file)
    }
  }

  return null
}

/**
 * Re-checks the saved files.
 * A missing one fails the record.
 */
export async function completeSaving(id: string): Promise<void> {
  const record = await getTool(id)

  if (isNil(record) || record.status !== 'saving') {
    return
  }

  // A faces run that finds nothing is a finished run with no output of its own.
  const isNoFaces = record.outcome === 'no-faces' && record.outputs.length === 0
  let missing: string | null = null

  if (!isNoFaces) {
    missing = await missingOutput(record)
  }

  if (!isNil(missing)) {
    const detail = missing === 'no output' ? 'no output' : `missing file ${missing}`

    await updateTool(id, (current) => {
      if (current.status !== 'saving') {
        return null
      }

      return { ...current, status: 'failed', error: `Tool output is incomplete: ${detail}` }
    })

    return
  }

  const item = await createToolItem(record)

  await updateTool(id, (current) => {
    if (current.status !== 'saving') {
      return null
    }

    let outputs = current.outputs

    if (!isNil(item)) {
      outputs = [item.output]
    }

    return {
      ...current,
      status: 'completed',
      progress: 100,
      savedAs: item?.recordId ?? current.savedAs,
      outputs,
    }
  })
}

/**
 * Applies the restart rules to every record left behind.
 * Then starts the queue.
 */
async function resumeRecord(record: ToolRecord): Promise<void> {
  const action = restartActionOf(record)

  if (action === 'none') {
    return
  }

  if (action === 'recheck') {
    await completeSaving(record.id)

    return
  }

  if (action === 'cancel') {
    await updateTool(record.id, (current) => {
      if (!isOneOf(BOOT_CANCELLED_STATUSES, current.status)) {
        return null
      }

      return {
        ...current,
        status: 'cancelled',
        reason: TOOL_APP_CLOSED_REASON,
        progress: undefined,
        waitingFor: undefined,
        queuePosition: undefined,
      }
    })

    return
  }

  if (action === 'fail') {
    await updateTool(record.id, (current) => {
      if (current.status !== 'running') {
        return null
      }

      return { ...current, status: 'failed', error: TOOL_STOPPED_MESSAGE }
    })

    return
  }

  // A run can take minutes, so schedule it and return to the caller.
  void startTool(record.id).catch((error: unknown) => {
    console.error('[unplatform-ai] tool resume start failed', error)
  })
}

export async function resumeTools(): Promise<void> {
  for (const record of await listTools()) {
    try {
      await resumeRecord(record)
    } catch (error) {
      console.error('[unplatform-ai] tool resume failed', record.id, error)
    }
  }
}
