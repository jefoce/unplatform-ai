import 'server-only'

import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'

import type { EditStack, EditVersion } from '@/core/schemas/edit-stack'
import { isRecordSource, type ToolOutput, type ToolRecord } from '@/core/schemas/tool-record'
import { toolLabelForRole } from '@/core/tools/tool-catalog'

import { removeEditVersionFiles } from '../edits/edit-files'
import { syncRecordEditSummary } from '../edits/record-summary'
import { readEditStack, saveEditStack } from '../repos/edit-stacks'
import { withLock } from '../sync/lock'
import { resolveToolSource, type SourceImage } from '../tools/source'
import type { SourceVideo } from '../tools/video/source'
import {
  buildGeneration,
  buildImage,
  type NewItem,
  type SourceVersionResult,
} from './tool-item-build'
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

function outputUrl(output: ToolOutput): string | null {
  if (!URL.canParse(output.file)) {
    return null
  }

  const url = new URL(output.file)

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return null
  }

  return output.file
}

interface OriginalVersionParams {
  source: SourceImage | SourceVideo
}

function originalVersion(params: OriginalVersionParams): EditVersion {
  const { source } = params
  let durationSec: number | undefined

  if ('durationSec' in source) {
    durationSec = source.durationSec
  }

  return {
    id: randomUUID(),
    parentId: null,
    toolId: 'original',
    file: source.ref,
    width: source.width,
    height: source.height,
    hasAlpha: source.hasAlpha,
    durationSec,
    label: 'Original',
    createdAt: new Date().toISOString(),
    status: 'completed',
  }
}

interface RemoteVersionParams {
  record: ToolRecord
  output: ToolOutput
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
  const sourceKind = record.source.recordKind
  const fromVersionId = record.fromVersionId ?? null
  let source: SourceImage | SourceVideo

  if (sourceKind === 'video') {
    source = await resolveToolSource({ record, fromVersionId, kind: 'video' })
  } else {
    source = await resolveToolSource({ record, fromVersionId, kind: 'image' })
  }

  const downloaded = await downloadToolOutput({ record, output })

  return {
    sourceRecordId,
    parent: originalVersion({ source }),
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
      label: toolLabelForRole(record.role),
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

interface RemoveTempParams {
  file: string | undefined
}

async function removeTemp(params: RemoveTempParams): Promise<void> {
  const { file } = params

  if (isNil(file)) {
    return
  }

  await fs.unlink(file).catch(() => {})
  await fs.rmdir(path.dirname(file)).catch(() => {})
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

  const local = await sourceVersion({ record })
  const isRemote = isNil(local)
  const versions = local ?? (await remoteVersions({ record }))

  if (isNil(versions)) {
    return null
  }

  let item: NewItem

  if (record.source.recordKind === 'image') {
    item = await buildImage({ record, versions })
  } else {
    item = await buildGeneration({ record, versions })
  }

  if (isRemote) {
    await removeTemp({ file: versions.resultPath })
  } else {
    await removeEditVersionFiles(versions.sourceRecordId, versions.result)
    await syncRecordEditSummary(versions.sourceRecordId)
  }

  return item
}
