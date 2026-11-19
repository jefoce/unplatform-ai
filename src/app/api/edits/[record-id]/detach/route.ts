import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'
import { z } from 'zod'

import type { EditStack, EditVersion } from '@/core/schemas/edit-stack'
import type { GenerationRecord } from '@/core/schemas/generation-record'
import type {
  ImageGenerationInput,
  ImageOutputMediaType,
  ImageRecord,
} from '@/core/schemas/image-record'
import { syncRecordEditSummary } from '@/server/edits/record-summary'
import { HttpError } from '@/server/errors'
import { copyAtomic } from '@/server/fs/export-files'
import { resolveMediaRef } from '@/server/fs/media-ref'
import { errorResponse, jsonResponse, zodError } from '@/server/http'
import { IMAGES_DIR } from '@/server/paths'
import { readEditStack, saveEditStack } from '@/server/repos/edit-stacks'
import { getGeneration } from '@/server/repos/generations'
import { getImage, saveImage } from '@/server/repos/images'
import { assertLocalRequest, readJsonBody } from '@/server/request-guard'

export const dynamic = 'force-dynamic'

const ParamsSchema = z.object({ 'record-id': z.uuid() })
const DetachBodySchema = z.object({ versionId: z.uuid() })

interface EditDetachParams {
  'record-id': string
}

interface EditDetachRouteContext {
  params: Promise<EditDetachParams>
}

interface DetachedStackParams {
  recordId: string
  version: EditVersion
  file: string
}

interface DetachRecordParams {
  recordId: string
  version: EditVersion
}

const MEDIA_TYPES = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
} satisfies Record<string, ImageOutputMediaType>

function inputFrom(
  source: ImageRecord | null,
  generation: GenerationRecord | null,
): ImageGenerationInput {
  if (!isNil(source)) {
    return source.input
  }

  if (isNil(generation)) {
    throw new HttpError(404, 'Record not found')
  }

  return {
    presetId: generation.input.presetId,
    prompt: generation.input.prompt,
    count: 1,
    aspectRatio: generation.input.aspectRatio,
    resolution: null,
    quality: null,
    background: null,
    references: [],
    seed: null,
  }
}

function detachedStack(params: DetachedStackParams): EditStack {
  const { recordId, version, file } = params
  const versionId = randomUUID()

  return {
    recordId,
    coverId: versionId,
    versions: [
      {
        id: versionId,
        parentId: null,
        toolId: version.toolId,
        file: `images/${file}`,
        width: version.width,
        height: version.height,
        hasAlpha: version.hasAlpha,
        label: 'Original',
        createdAt: new Date().toISOString(),
        status: 'completed',
      },
    ],
  }
}

interface CopiedVersionFile {
  file: string
  mediaType: ImageOutputMediaType
  bytes: number
}

interface DetachedRecordFile {
  record: ImageRecord
  file: string
}

async function copyVersionFile(params: DetachRecordParams): Promise<CopiedVersionFile> {
  const { recordId, version } = params

  const resolved = await resolveMediaRef(['edits', recordId, version.id])
  const ext = path.extname(resolved.absolutePath).toLowerCase()
  const mediaType = MEDIA_TYPES[ext as keyof typeof MEDIA_TYPES]

  if (isNil(mediaType)) {
    throw new HttpError(400, 'Unsupported version file type')
  }

  const newId = randomUUID()
  const file = `${newId}-0${ext}`
  const target = path.join(IMAGES_DIR, file)

  await fs.mkdir(IMAGES_DIR, { recursive: true })
  await copyAtomic(resolved.absolutePath, target)

  const stats = await fs.stat(target)

  return { file, mediaType, bytes: stats.size }
}

async function buildRecord(params: DetachRecordParams): Promise<DetachedRecordFile> {
  const { recordId, version } = params
  const copied = await copyVersionFile(params)
  const source = await getImage(recordId)
  let generation: GenerationRecord | null = null

  if (isNil(source)) {
    generation = await getGeneration(recordId)
  }

  const base = source ?? generation

  if (isNil(base)) {
    throw new HttpError(404, 'Record not found')
  }

  const now = new Date().toISOString()

  const record: ImageRecord = {
    id: randomUUID(),
    createdAt: now,
    updatedAt: now,
    status: 'completed',
    provider: base.provider,
    source: base.source,
    preset: base.preset,
    presetSnapshot: base.presetSnapshot,
    input: inputFrom(source, generation),
    outputs: [
      {
        id: randomUUID(),
        index: 0,
        status: 'saved',
        file: copied.file,
        mediaType: copied.mediaType,
        width: version.width,
        height: version.height,
        bytes: copied.bytes,
        favorite: false,
        seed: null,
      },
    ],
    seedUsed: null,
    derivedFrom: recordId,
    cost: {
      currency: 'USD',
      unit: 'image',
      estimatedUsd: 0,
      actualUsd: 0,
      priceSource: 'unknown',
      billed: false,
    },
  }

  return { record, file: copied.file }
}

async function detachRecord(params: DetachRecordParams): Promise<string> {
  const { recordId, version } = params
  const stack = await readEditStack(recordId)

  if (isNil(stack)) {
    throw new HttpError(404, 'Edit stack not found')
  }

  const found = stack.versions.find((entry) => {
    return entry.id === version.id
  })

  if (isNil(found) || found.status !== 'completed') {
    throw new HttpError(400, 'Only a completed version can be saved')
  }

  const { record, file } = await buildRecord(params)

  await saveImage(record)
  await saveEditStack(detachedStack({ recordId: record.id, version, file }))
  await syncRecordEditSummary(record.id)

  return record.id
}

export async function POST(request: Request, context: EditDetachRouteContext) {
  try {
    assertLocalRequest(request)
    const params = ParamsSchema.safeParse(await context.params)

    if (!params.success) {
      return zodError(params.error)
    }

    const body = DetachBodySchema.safeParse(await readJsonBody(request))

    if (!body.success) {
      return zodError(body.error)
    }

    const stack = await readEditStack(params.data['record-id'])

    if (isNil(stack)) {
      throw new HttpError(404, 'Edit stack not found')
    }

    const version = stack.versions.find((entry) => {
      return entry.id === body.data.versionId
    })

    if (isNil(version)) {
      throw new HttpError(404, 'Version not found')
    }

    if (version.status !== 'completed') {
      throw new HttpError(400, 'Only a completed version can be saved')
    }

    const recordId = await detachRecord({ recordId: params.data['record-id'], version })

    return jsonResponse({ recordId })
  } catch (error) {
    return errorResponse(error)
  }
}
