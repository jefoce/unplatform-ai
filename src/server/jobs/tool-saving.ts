import 'server-only'

import { isNil } from 'lodash-es'

import type { ToolRecord } from '@/core/schemas/tool-record'

import { updateTool } from '../repos/tools'
import { buildToolItem, cleanupToolItem } from './tool-new-item'
import { writeRemoteRunVersion } from './tool-remote-version'

interface CompleteSavingParams {
  id: string
  record: ToolRecord
}

/**
 * Persists savedAs before source cleanup, then marks the new item completed.
 * A retry finds the saved destination and repeats cleanup idempotently.
 */
export async function completeToolItemSaving(params: CompleteSavingParams): Promise<void> {
  const { id, record } = params
  const item = await buildToolItem(record)

  if (isNil(item)) {
    await updateTool(id, (current) => {
      if (current.status !== 'saving') {
        return null
      }

      return { ...current, status: 'completed', progress: 100 }
    })

    return
  }

  if (isNil(record.savedAs)) {
    const marked = await updateTool(id, (current) => {
      if (current.status !== 'saving') {
        return null
      }

      return { ...current, savedAs: item.recordId, outputs: [item.output] }
    })

    if (isNil(marked)) {
      return
    }
  }

  await cleanupToolItem(record)

  await updateTool(id, (current) => {
    if (current.status !== 'saving') {
      return null
    }

    return {
      ...current,
      status: 'completed',
      progress: 100,
      savedAs: item.recordId,
      outputs: [item.output],
    }
  })
}

/**
 * Reuses an already appended version or writes the remote result once.
 */
export async function completeRunVersionSaving(params: CompleteSavingParams): Promise<void> {
  const { id, record } = params
  const versionOutputs = await writeRemoteRunVersion({ record })

  await updateTool(id, (current) => {
    if (current.status !== 'saving') {
      return null
    }

    const outputs = versionOutputs ?? current.outputs

    return {
      ...current,
      status: 'completed',
      progress: 100,
      outputs,
    }
  })
}
