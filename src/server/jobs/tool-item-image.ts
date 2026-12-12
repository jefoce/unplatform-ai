import 'server-only'

import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'

import type { EditVersion } from '@/core/schemas/edit-stack'
import type {
  ImageGenerationInput,
  ImageOutputMediaType,
  ImageRecord,
} from '@/core/schemas/image-record'
import type { ToolRecord } from '@/core/schemas/tool-record'
import type { UploadItem } from '@/core/schemas/upload-item'
import { toolItemPreset } from '@/core/tools/tool-item-preset'

import { copyAtomic } from '../fs/export-files'
import { IMAGES_DIR } from '../paths'
import { getImage, saveImage } from '../repos/images'
import {
  type BuildItemParams,
  MEDIA_TYPES,
  type NewItem,
  resultAbsolutePath,
  saveStack,
  toolItemMeta,
  versionPair,
  ZERO_IMAGE_COST,
} from './tool-item-build'
import { toolOutputRef } from './tool-output-files'

interface UploadImageInputParams {
  upload: UploadItem | undefined
  result: EditVersion
  presetId: string
}

function uploadImageInput(params: UploadImageInputParams): ImageGenerationInput {
  const { upload, result, presetId } = params

  if (isNil(upload)) {
    throw new Error('An upload source is required for a new item')
  }

  return {
    presetId,
    prompt: '',
    count: 1,
    aspectRatio: `${result.width}:${result.height}`,
    resolution: null,
    quality: null,
    background: null,
    references: [upload.id],
    seed: null,
  }
}

interface ImageRecordParams {
  record: ToolRecord
  source: ImageRecord | null
  upload: UploadItem | undefined
  result: EditVersion
  recordId: string
  now: string
  file: string
  mediaType: ImageOutputMediaType
  bytes: number
  sourceVersionNumber: number | null
}

function imageRecord(params: ImageRecordParams): ImageRecord {
  const {
    record,
    source,
    upload,
    result,
    recordId,
    now,
    file,
    mediaType,
    bytes,
    sourceVersionNumber,
  } = params

  const preset = source?.preset ?? toolItemPreset(record)

  return {
    id: recordId,
    createdAt: now,
    updatedAt: now,
    status: 'completed',
    provider: source?.provider ?? 'openrouter',
    source: source?.source,
    preset,
    presetSnapshot: source?.presetSnapshot,
    input: source?.input ?? uploadImageInput({ upload, result, presetId: preset.id }),
    outputs: [
      {
        id: randomUUID(),
        index: 0,
        status: 'saved',
        file,
        mediaType,
        width: result.width,
        height: result.height,
        bytes,
        favorite: false,
        seed: null,
      },
    ],
    seedUsed: null,
    derivedFrom: source?.id,
    origin: record.origin,
    tool: toolItemMeta({ record, source, upload, sourceVersionNumber }),
    cost: ZERO_IMAGE_COST,
  }
}

export async function buildImage(params: BuildItemParams): Promise<NewItem> {
  const { record, versions } = params
  const { sourceRecordId, result, upload } = versions
  let source: ImageRecord | null = null

  if (!isNil(sourceRecordId)) {
    source = await getImage(sourceRecordId)
  }

  const absolutePath = await resultAbsolutePath(versions)
  const ext = path.extname(absolutePath).toLowerCase()
  const mediaType = MEDIA_TYPES[ext as keyof typeof MEDIA_TYPES]

  if (isNil(mediaType)) {
    throw new Error(`Unsupported tool output type ${ext}`)
  }

  // The tool record id makes a recheck after a crash overwrite the same card.
  const recordId = record.id
  const now = new Date().toISOString()
  const file = `${recordId}-0${ext}`
  const target = path.join(IMAGES_DIR, file)

  await fs.mkdir(IMAGES_DIR, { recursive: true })
  await copyAtomic(absolutePath, target)

  const stats = await fs.stat(target)
  const [v1, v2] = await versionPair({ record, versions, recordId })

  const image = imageRecord({
    record,
    source,
    upload,
    result,
    recordId,
    now,
    file,
    mediaType,
    bytes: stats.size,
    sourceVersionNumber: versions.parentNumber,
  })

  await saveImage(image)
  await saveStack({ recordId, root: v1 ?? null, version: v2 })

  return {
    recordId,
    output: {
      index: 0,
      kind: 'image',
      file: toolOutputRef(target),
      role: 'primary',
      width: result.width,
      height: result.height,
    },
  }
}
