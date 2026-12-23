import 'server-only'

import { randomUUID } from 'node:crypto'
import path from 'node:path'

import { isEmpty, isNil } from 'lodash-es'

import { versionNumberFor } from '@/core/edits/version-tree'
import type { EditStack, EditVersion } from '@/core/schemas/edit-stack'
import { isRecordSource, type ToolRecord, type ToolRecordOutput } from '@/core/schemas/tool-record'
import { toolRunLabel } from '@/core/tools/tool-catalog'

import { syncRecordEditSummary } from '../edits/record-summary'
import { removeEditVersionFiles } from '../fs/edit-files'
import { removeTempDir } from '../fs/temp-dir'
import { STORAGE_TMP_DIR } from '../paths'
import { readEditStack, saveEditStack } from '../repos/edit-stacks'
import { withLock } from '../sync/lock'
import { resolveToolSource, type SourceImage } from '../tools/source'
import type { SourceVideo } from '../tools/video/source'
import { type NewItem, originalVersion, type SourceVersionResult } from './tool-item-build'
import { buildImage } from './tool-item-image'
import { buildGeneration } from './tool-item-video'
import { existingNewItem } from './tool-new-existing'
import { uploadVersions } from './tool-new-upload'
import { downloadToolOutput } from './tool-output-download'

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

  if (isEmpty(kept)) {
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

/**
 * Reads the source version still attached to its record without removing it.
 * The destination record must exist before cleanup drops it.
 */
async function readSourceVersion(params: SourceVersionParams): Promise<SourceVersionResult | null> {
  const { record } = params

  if (!isRecordSource(record.source)) {
    return null
  }

  const sourceRecordId = record.source.recordId
  const kind = record.source.recordKind === 'video' ? 'video' : 'image'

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

    let parentNumber: number | null = null

    if (!isNil(parent)) {
      parentNumber = versionNumberFor(stack.versions, parent.id)
    }

    return {
      kind,
      sourceRecordId,
      parent: parent ?? null,
      parentNumber,
      result,
    }
  })
}

function outputUrl(output: ToolRecordOutput): string | null {
  if (!URL.canParse(output.file)) {
    return null
  }

  const url = new URL(output.file)

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return null
  }

  return output.file
}

interface RemoteVersionParams {
  record: ToolRecord
  output: ToolRecordOutput
}

/**
 * Copies the remote result beside its source cover so the new item keeps
 * the same V1 and V2 stack shape as a local run.
 */
async function remoteVersion(params: RemoteVersionParams): Promise<SourceVersionResult> {
  const { record, output } = params

  if (!isRecordSource(record.source)) {
    throw new Error('The tool source is not a record')
  }

  const sourceRecordId = record.source.recordId
  const sourceKind = record.source.recordKind === 'video' ? 'video' : 'image'
  const fromVersionId = record.fromVersionId ?? null
  let source: SourceImage | SourceVideo

  if (sourceKind === 'video') {
    source = await resolveToolSource({ record, fromVersionId, kind: 'video' })
  } else {
    source = await resolveToolSource({ record, fromVersionId, kind: 'image' })
  }

  const downloaded = await downloadToolOutput({ record, output })
  const sourceStack = await readEditStack(sourceRecordId)
  const sourceVersionId = source.parentVersionId
  let parentNumber = 1

  if (!isNil(sourceStack) && !isNil(sourceVersionId)) {
    parentNumber = versionNumberFor(sourceStack.versions, sourceVersionId) ?? 1
  }

  return {
    kind: sourceKind,
    sourceRecordId,
    parent: originalVersion({ source }),
    parentNumber,
    resultPath: downloaded.file,
    result: {
      id: randomUUID(),
      parentId: null,
      toolId: record.id,
      file: downloaded.file,
      width: downloaded.width,
      height: downloaded.height,
      hasAlpha: downloaded.hasAlpha,
      durationSec: downloaded.durationSec,
      label: toolRunLabel(record.role, record.inputs),
      createdAt: new Date().toISOString(),
      status: 'completed',
    },
  }
}

interface RemoteVersionsParams {
  record: ToolRecord
}

async function remoteVersions(params: RemoteVersionsParams): Promise<SourceVersionResult | null> {
  const { record } = params

  if (!isRecordSource(record.source)) {
    return null
  }

  const output = record.outputs.find((entry) => {
    return entry.role === 'primary'
  })

  if (isNil(output) || isNil(outputUrl(output))) {
    return null
  }

  return withLock(record.source.recordId, () => {
    return remoteVersion({ record, output })
  })
}

/**
 * Saves a destination image or generation record without touching the source version.
 * A retry detects the record and stack already written under the tool id.
 */
export async function buildToolItem(record: ToolRecord): Promise<NewItem | null> {
  if (record.destination !== 'new-item') {
    return null
  }

  const existing = await existingNewItem(record)

  if (!isNil(existing)) {
    return existing
  }

  const local = await readSourceVersion({ record })
  const versions = local ?? (await remoteVersions({ record })) ?? (await uploadVersions(record))

  if (isNil(versions)) {
    return null
  }

  if (versions.kind === 'image') {
    return buildImage({ record, versions })
  }

  return buildGeneration({ record, versions })
}

/**
 * Removes the source result version and run temp files.
 * Safe to repeat after a crash because a missing source version is a no-op.
 */
export async function cleanupToolItem(record: ToolRecord): Promise<void> {
  if (record.destination !== 'new-item') {
    return
  }

  if (isRecordSource(record.source)) {
    const sourceRecordId = record.source.recordId

    const result = await withLock(sourceRecordId, async () => {
      const stack = await readEditStack(sourceRecordId)

      if (isNil(stack)) {
        return null
      }

      const target = stack.versions.find((version) => {
        return version.toolId === record.id
      })

      if (isNil(target)) {
        return null
      }

      await removeVersion({ recordId: sourceRecordId, stack, version: target })

      return target
    })

    if (!isNil(result)) {
      await removeEditVersionFiles(sourceRecordId, result)
      await syncRecordEditSummary(sourceRecordId)
    }
  }

  await removeTempDir(path.join(STORAGE_TMP_DIR, record.id))
}

/**
 * Saves a finished run as its own image or generation record.
 * Returns null when the run keeps appending to its source record.
 */
export async function createToolItem(record: ToolRecord): Promise<NewItem | null> {
  const item = await buildToolItem(record)

  if (isNil(item)) {
    return null
  }

  await cleanupToolItem(record)

  return item
}
