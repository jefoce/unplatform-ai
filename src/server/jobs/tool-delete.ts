import 'server-only'

import { isEmpty, isNil } from 'lodash-es'

import type { ToolRecord } from '@/core/schemas/tool-record'
import {
  blocksToolDeletion,
  TOOL_CANCEL_UNCONFIRMED_MESSAGE,
  TOOL_SOURCE_DELETED_REASON,
} from '@/core/tools/tool-types'

import { HttpError } from '../errors'
import { removeTempDir } from '../fs/temp-dir'
import { deleteTool, getTool, listTools } from '../repos/tools'
import { toolRunId } from '../tools/common'
import { runScratchDirPath, runTempDirPath } from '../tools/tool-run-outputs'
import { forgetProviderCancel, isToolOwnedByRecord } from './tool-cancel'
import { cancelTool, isToolOwned } from './tool-queue'

export type DeleteToolResult = 'deleted' | 'not_found' | 'unconfirmed'

/**
 * Removes the content a deleted tool record owned.
 * The shared run temp dir goes with the last tool that used it.
 */
async function removeToolFiles(record: ToolRecord): Promise<void> {
  await removeTempDir(runScratchDirPath(record.id))

  const runId = toolRunId(record)

  const others = (await listTools()).filter((other) => {
    return other.id !== record.id && toolRunId(other) === runId
  })

  if (isEmpty(others)) {
    await removeTempDir(runTempDirPath(runId))
  }
}

/**
 * Drops tool records for one deleted record with their scratch and temp dirs.
 * Any active or unconfirmed run is cancelled and awaited first.
 * An unconfirmed cancel refuses the cascade with 409 and keeps records and files.
 */
export async function deleteToolsForRecord(recordId: string): Promise<void> {
  const records = await listTools()

  const owned = records.filter((record) => {
    return isToolOwnedByRecord(record, recordId)
  })

  const blocking = owned.filter((record) => {
    return blocksToolDeletion(record.status)
  })

  if (!isEmpty(blocking)) {
    const outcomes = await Promise.all(
      blocking.map((record) => {
        return cancelTool(record.id, TOOL_SOURCE_DELETED_REASON)
      }),
    )

    if (
      outcomes.some((outcome) => {
        return outcome === 'unconfirmed'
      })
    ) {
      throw new HttpError(409, TOOL_CANCEL_UNCONFIRMED_MESSAGE)
    }
  }

  const current = await listTools()

  const stillOwned = current.filter((record) => {
    return isToolOwnedByRecord(record, recordId)
  })

  if (
    stillOwned.some((record) => {
      return blocksToolDeletion(record.status)
    })
  ) {
    throw new HttpError(409, TOOL_CANCEL_UNCONFIRMED_MESSAGE)
  }

  for (const record of stillOwned) {
    await deleteTool(record.id)
    forgetProviderCancel(record.id)
    await removeTempDir(runScratchDirPath(record.id))
  }

  await removeTempDir(runTempDirPath(recordId))
}

/**
 * Deletes one tool record only after any active or unconfirmed run is cancelled
 * and settled. Keeps the record and its files when the cancel is unconfirmed.
 */
export async function deleteToolWhenIdle(id: string): Promise<DeleteToolResult> {
  const record = await getTool(id)

  if (isNil(record)) {
    return 'not_found'
  }

  if (blocksToolDeletion(record.status) || isToolOwned(id)) {
    const outcome = await cancelTool(id)

    if (outcome === 'unconfirmed') {
      return 'unconfirmed'
    }

    if (outcome === 'not_found') {
      return 'not_found'
    }
  }

  const current = await getTool(id)

  if (isNil(current)) {
    return 'not_found'
  }

  if (blocksToolDeletion(current.status) || isToolOwned(id)) {
    return 'unconfirmed'
  }

  await deleteTool(id)
  forgetProviderCancel(id)
  await removeToolFiles(current)

  return 'deleted'
}
