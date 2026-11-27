import 'server-only'

import { isNil } from 'lodash-es'

import type { EditStack, EditVersion } from '@/core/schemas/edit-stack'
import { isRecordSource, type ToolOutput, type ToolRecord } from '@/core/schemas/tool-record'

import { removeEditVersionFiles } from '../edits/edit-files'
import { syncRecordEditSummary } from '../edits/record-summary'
import { readEditStack, saveEditStack } from '../repos/edit-stacks'
import { withLock } from '../sync/lock'
import { buildGeneration, buildImage } from './tool-item-build'

export interface SourceVersionResult {
  sourceRecordId: string
  parent: EditVersion | null
  result: EditVersion
}

export interface NewItem {
  recordId: string
  output: ToolOutput
}

interface SourceVersionParams {
  record: ToolRecord
}

interface RemoveVersionParams {
  recordId: string
  stack: EditStack
  version: EditVersion
}

async function removeVersion(params: RemoveVersionParams): Promise<void> {
  const { recordId, stack, version } = params

  const kept = stack.versions.filter((entry) => {
    return entry.id !== version.id
  })

  if (kept.length === 0) {
    return
  }

  const isCoverKept = kept.some((entry) => {
    return entry.id === stack.coverId
  })

  const lastKept = kept.at(-1)
  let coverId = stack.coverId

  if (!isCoverKept && !isNil(lastKept)) {
    coverId = lastKept.id
  }

  await saveEditStack({ recordId, coverId, versions: kept })
}

async function sourceVersion(params: SourceVersionParams): Promise<SourceVersionResult | null> {
  const { record } = params

  if (!isRecordSource(record.source)) {
    return null
  }

  const sourceRecordId = record.source.recordId

  return withLock(sourceRecordId, async () => {
    const stack = await readEditStack(sourceRecordId)

    if (isNil(stack)) {
      return null
    }

    const result = stack.versions.find((version) => {
      return version.toolId === record.id
    })

    if (isNil(result)) {
      return null
    }

    const parent = stack.versions.find((version) => {
      return version.id === result.parentId
    })

    await removeVersion({ recordId: sourceRecordId, stack, version: result })

    return { sourceRecordId, parent: parent ?? null, result }
  })
}

/**
 * Saves a finished run as its own image or generation record.
 * Returns null when the run keeps appending to its source record.
 */
export async function createToolItem(record: ToolRecord): Promise<NewItem | null> {
  if (record.destination !== 'new-item' || !isRecordSource(record.source)) {
    return null
  }

  if (!isNil(record.savedAs)) {
    return null
  }

  const versions = await sourceVersion({ record })

  if (isNil(versions)) {
    return null
  }

  let item: NewItem

  if (record.source.recordKind === 'image') {
    item = await buildImage({ record, versions })
  } else {
    item = await buildGeneration({ record, versions })
  }

  await removeEditVersionFiles(versions.sourceRecordId, versions.result)
  await syncRecordEditSummary(versions.sourceRecordId)

  return item
}
