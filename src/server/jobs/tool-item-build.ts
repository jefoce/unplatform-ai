import 'server-only'

import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'

import type { EditVersion } from '@/core/schemas/edit-stack'
import type { GenerationRecord } from '@/core/schemas/generation-record'
import type { ImageOutputMediaType, ImageRecord } from '@/core/schemas/image-record'
import type { ToolOutput, ToolRecord } from '@/core/schemas/tool-record'

import { appendEditVersion } from '../edits/append-version'
import { editRecordDir, editVersionFileName, editVersionRef } from '../edits/edit-files'
import { syncRecordEditSummary } from '../edits/record-summary'
import { copyAtomic } from '../fs/export-files'
import { resolveMediaRef } from '../fs/media-ref'
import { DOWNLOADS_DIR, IMAGES_DIR } from '../paths'
import { saveEditStack } from '../repos/edit-stacks'
import { getGeneration, saveGeneration } from '../repos/generations'
import { getImage, saveImage } from '../repos/images'

const MEDIA_TYPES = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
} satisfies Record<string, ImageOutputMediaType>

const ZERO_IMAGE_COST = {
  currency: 'USD',
  unit: 'image',
  estimatedUsd: 0,
  actualUsd: 0,
  priceSource: 'unknown',
  billed: false,
} as const

const ZERO_GENERATION_COST = {
  currency: 'USD',
  pricePerSec: 0,
  priceSource: 'unknown',
  estimatedUsd: 0,
  actualUsd: 0,
  isByok: null,
  billed: false,
} as const

/**
 * Source and result versions to copy. `resultPath` holds an absolute file
 * when the result is not a stored media ref.
 */
export interface SourceVersionResult {
  sourceRecordId: string
  parent: EditVersion | null
  result: EditVersion
  resultPath?: string
}

export interface NewItem {
  recordId: string
  output: ToolOutput
}

export interface BuildItemParams {
  record: ToolRecord
  versions: SourceVersionResult
}

interface BuildVersionParams extends BuildItemParams {
  recordId: string
}

interface CopyVersionParams {
  recordId: string
  version: EditVersion
  parentId: string | null
  label: string
  sourcePath?: string
}

interface SaveStackParams {
  recordId: string
  root: EditVersion | null
  version: EditVersion
}

async function copyVersion(params: CopyVersionParams): Promise<EditVersion> {
  const { recordId, version, parentId, label, sourcePath } = params
  const absolutePath = sourcePath ?? (await resolveMediaRef(version.file.split('/'))).absolutePath
  const ext = path.extname(absolutePath)
  const versionId = randomUUID()
  const name = editVersionFileName({ versionId, ext })
  const dir = editRecordDir(recordId)

  await fs.mkdir(dir, { recursive: true })
  await copyAtomic(absolutePath, path.join(dir, name))

  return {
    id: versionId,
    parentId,
    toolId: 'original',
    file: editVersionRef({ recordId, name }),
    width: version.width,
    height: version.height,
    hasAlpha: version.hasAlpha,
    durationSec: version.durationSec,
    label,
    createdAt: new Date().toISOString(),
    status: 'completed',
  }
}

async function saveStack(params: SaveStackParams): Promise<void> {
  const { recordId, root, version } = params

  if (isNil(root)) {
    await saveEditStack({ recordId, coverId: version.id, versions: [version] })
    await syncRecordEditSummary(recordId)

    return
  }

  await appendEditVersion({ recordId, root, version, parentId: root.id })
}

async function versionPair(params: BuildVersionParams): Promise<[EditVersion | null, EditVersion]> {
  const { recordId, versions } = params
  const { parent, result } = versions
  let v1: EditVersion | null = null

  if (!isNil(parent)) {
    v1 = await copyVersion({ recordId, version: parent, parentId: null, label: 'Original' })
  }

  const v2 = await copyVersion({
    recordId,
    version: result,
    parentId: v1?.id ?? null,
    label: result.label,
    sourcePath: versions.resultPath,
  })

  return [v1, v2]
}

async function resultAbsolutePath(versions: SourceVersionResult): Promise<string> {
  if (!isNil(versions.resultPath)) {
    return versions.resultPath
  }

  return (await resolveMediaRef(versions.result.file.split('/'))).absolutePath
}

export async function buildImage(params: BuildItemParams): Promise<NewItem> {
  const { record, versions } = params
  const { sourceRecordId, result } = versions
  const source = await getImage(sourceRecordId)

  if (isNil(source)) {
    throw new Error(`Tool source ${sourceRecordId} is not an image`)
  }

  const absolutePath = await resultAbsolutePath(versions)
  const ext = path.extname(absolutePath).toLowerCase()
  const mediaType = MEDIA_TYPES[ext as keyof typeof MEDIA_TYPES]

  if (isNil(mediaType)) {
    throw new Error(`Unsupported tool output type ${ext}`)
  }

  const recordId = randomUUID()
  const now = new Date().toISOString()
  const file = `${recordId}-0${ext}`
  const target = path.join(IMAGES_DIR, file)

  await fs.mkdir(IMAGES_DIR, { recursive: true })
  await copyAtomic(absolutePath, target)

  const stats = await fs.stat(target)
  const [v1, v2] = await versionPair({ record, versions, recordId })

  const image: ImageRecord = {
    id: recordId,
    createdAt: now,
    updatedAt: now,
    status: 'completed',
    provider: source.provider,
    source: source.source,
    preset: source.preset,
    presetSnapshot: source.presetSnapshot,
    input: source.input,
    outputs: [
      {
        id: randomUUID(),
        index: 0,
        status: 'saved',
        file,
        mediaType,
        width: result.width,
        height: result.height,
        bytes: stats.size,
        favorite: false,
        seed: null,
      },
    ],
    seedUsed: null,
    derivedFrom: sourceRecordId,
    origin: record.origin,
    cost: ZERO_IMAGE_COST,
  }

  await saveImage(image)
  await saveStack({ recordId, root: v1 ?? null, version: v2 })

  return {
    recordId,
    output: {
      index: 0,
      kind: 'image',
      file: target,
      role: 'primary',
      width: result.width,
      height: result.height,
    },
  }
}

export async function buildGeneration(params: BuildItemParams): Promise<NewItem> {
  const { record, versions } = params
  const { sourceRecordId, result } = versions
  const source = await getGeneration(sourceRecordId)

  if (isNil(source)) {
    throw new Error(`Tool source ${sourceRecordId} is not a generation`)
  }

  const absolutePath = await resultAbsolutePath(versions)
  const ext = path.extname(absolutePath)
  const recordId = randomUUID()
  const now = new Date().toISOString()
  const video = `${recordId}${ext}`
  const target = path.join(DOWNLOADS_DIR, video)

  await fs.mkdir(DOWNLOADS_DIR, { recursive: true })
  await copyAtomic(absolutePath, target)

  const stats = await fs.stat(target)
  const [v1, v2] = await versionPair({ record, versions, recordId })

  const generation: GenerationRecord = {
    ...source,
    id: recordId,
    createdAt: now,
    updatedAt: now,
    status: 'completed',
    origin: record.origin,
    cost: ZERO_GENERATION_COST,
    progress: { percent: 100, queuePosition: null, waitingOn: null },
    submit: undefined,
    job: undefined,
    download: undefined,
    downloadFailed: undefined,
    error: undefined,
    errorStatus: undefined,
    edits: undefined,
    seedUsed: source.seedUsed,
    favorite: false,
    output: {
      video,
      width: result.width,
      height: result.height,
      durationSec: result.durationSec,
      bytes: stats.size,
      hasAlpha: result.hasAlpha,
    },
  }

  await saveGeneration(generation)
  await saveStack({ recordId, root: v1 ?? null, version: v2 })

  return {
    recordId,
    output: {
      index: 0,
      kind: 'video',
      file: target,
      role: 'primary',
      width: result.width,
      height: result.height,
      durationSec: result.durationSec,
    },
  }
}
