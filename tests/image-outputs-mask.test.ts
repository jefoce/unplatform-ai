import { createHash, randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'
import sharp from 'sharp'
import { describe, expect, it } from 'vitest'

import { SEEDREAM_5_FLASH } from '@/core/presets/image/seedream/seedream-5-0-flash'
import type { ImageRecord } from '@/core/schemas/image-record'
import type { CallOutcome } from '@/server/jobs/image-calls'
import { finishImage, saveOutcome } from '@/server/jobs/image-outputs'
import { STORAGE_ROOT } from '@/server/paths'
import type { ImageResultItem } from '@/server/providers/types'
import { readEditStack } from '@/server/repos/edit-stacks'
import { getImage, imageOutputFile, saveImage } from '@/server/repos/images'
import { saveFileUpload } from '@/server/repos/uploads'
import { MASK_FRAMING_MESSAGE } from '@/server/tools/mask/align-guard'

import { createThreeVersionStack } from './helpers/edit-version-fixtures'
import { imageRecord } from './helpers/image-record'

interface SolidParams {
  width: number
  height: number
  rgb: readonly [number, number, number]
}

async function solidPng(params: SolidParams): Promise<Buffer> {
  const { width, height, rgb } = params

  return sharp({
    create: {
      width,
      height,
      channels: 4,
      background: { r: rgb[0], g: rgb[1], b: rgb[2], alpha: 1 },
    },
  })
    .png()
    .toBuffer()
}

async function patternPng(width: number, height: number): Promise<Buffer> {
  const data = Buffer.alloc(width * height * 4)

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const offset = (y * width + x) * 4
      const isEven = (x + y) % 2 === 0
      const rgb = isEven ? [230, 40, 40] : [20, 180, 220]

      data[offset] = rgb[0] ?? 0
      data[offset + 1] = rgb[1] ?? 0
      data[offset + 2] = rgb[2] ?? 0
      data[offset + 3] = 255
    }
  }

  return sharp(data, { raw: { width, height, channels: 4 } })
    .png()
    .toBuffer()
}

interface MaskRectParams {
  width: number
  height: number
  rect: { x: number; y: number; width: number; height: number }
}

async function maskRectPng(params: MaskRectParams): Promise<Buffer> {
  const { width, height, rect } = params
  const data = Buffer.alloc(width * height * 4)

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const isInside =
        x >= rect.x && x < rect.x + rect.width && y >= rect.y && y < rect.y + rect.height

      const value = isInside ? 255 : 0
      const offset = (y * width + x) * 4

      data[offset] = value
      data[offset + 1] = value
      data[offset + 2] = value
      data[offset + 3] = 255
    }
  }

  return sharp(data, { raw: { width, height, channels: 4 } })
    .png()
    .toBuffer()
}

interface SaveUploadParams {
  bytes: Buffer
  width: number
  height: number
  name: string
}

async function saveUpload(params: SaveUploadParams) {
  const { bytes, width, height, name } = params

  return saveFileUpload({
    bytes,
    originalName: name,
    sha256: createHash('sha256').update(bytes).digest('hex'),
    width,
    height,
  })
}

function maskRecord(params: {
  uploadId: string
  mask: Buffer
  maskSourceRecordId?: string | null
  attachedTo?: ImageRecord['attachedTo']
}): ImageRecord {
  const { uploadId, mask, maskSourceRecordId, attachedTo } = params

  return imageRecord({
    id: randomUUID(),
    status: 'saving',
    attachedTo,
    input: {
      presetId: SEEDREAM_5_FLASH.id,
      maskMode: { transport: 'guide', regions: [], feather: 0 },
      maskPrimaryImageId: uploadId,
      maskSourceRecordId: maskSourceRecordId ?? null,
      masks: [`data:image/png;base64,${mask.toString('base64')}`],
      references: [],
    },
    outputs: [{ id: randomUUID(), index: 0, status: 'pending' }],
  })
}

function imageOutcome(bytes: Buffer): CallOutcome {
  const item: ImageResultItem = {
    b64: bytes.toString('base64'),
    mediaType: 'image/png',
  }

  return {
    start: 0,
    count: 1,
    items: [item],
    costUsd: 0.01,
    error: null,
    isUncertain: false,
  }
}

async function runJob(record: ImageRecord, modelBytes: Buffer) {
  const saved = await saveImage(record)
  const outcome = imageOutcome(modelBytes)

  await saveOutcome({ record: saved, outcome, resolved: [outcome] })
  await finishImage({ id: saved.id, resolved: [outcome] })

  const stored = await getImage(saved.id)

  if (isNil(stored)) {
    throw new Error('Expected the saved image record')
  }

  return stored
}

describe('image mask outputs', () => {
  it('saves the composite bytes for a fresh upload mask run', async () => {
    const uploadBytes = await solidPng({ width: 8, height: 8, rgb: [220, 40, 60] })

    const upload = await saveUpload({
      bytes: uploadBytes,
      width: 8,
      height: 8,
      name: 'mask-upload.png',
    })

    const mask = await maskRectPng({
      width: 8,
      height: 8,
      rect: { x: 2, y: 2, width: 4, height: 4 },
    })

    const modelBytes = await solidPng({ width: 8, height: 8, rgb: [20, 200, 40] })

    const stored = await runJob(
      maskRecord({ uploadId: upload.id, mask, maskSourceRecordId: null }),
      modelBytes,
    )

    const [output] = stored.outputs

    expect(stored.status).toBe('completed')
    expect(output?.status).toBe('saved')

    const file = isNil(output) ? null : imageOutputFile(output)

    if (isNil(file)) {
      throw new Error('Expected a saved output file')
    }

    const { data } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true })

    expect(data[0]).toBeCloseTo(220, -1)
    expect(data[1]).toBeCloseTo(40, -1)
    expect(data[2]).toBeCloseTo(60, -1)
    expect(stored.maskComposite).toBeDefined()
  })

  it('saves a failed output when an unattached mask run fails alignment', async () => {
    const uploadBytes = await patternPng(32, 32)

    const upload = await saveUpload({
      bytes: uploadBytes,
      width: 32,
      height: 32,
      name: 'mask-pattern.png',
    })

    const mask = await maskRectPng({
      width: 32,
      height: 32,
      rect: { x: 12, y: 12, width: 8, height: 8 },
    })

    const modelBytes = await solidPng({ width: 32, height: 32, rgb: [20, 200, 40] })

    const stored = await runJob(
      maskRecord({ uploadId: upload.id, mask, maskSourceRecordId: null }),
      modelBytes,
    )

    const [output] = stored.outputs

    expect(stored.status).toBe('failed')
    expect(output).toMatchObject({ status: 'failed', error: MASK_FRAMING_MESSAGE })
    expect(isNil(output) ? null : imageOutputFile(output)).toBeNull()
  })
})

describe('attached image mask outputs', () => {
  it('records a failed mask version when an attached mask run fails alignment', async () => {
    const stack = await createThreeVersionStack(STORAGE_ROOT)
    const sourceBytes = await patternPng(stack.upscaled.width, stack.upscaled.height)

    await fs.writeFile(path.join(STORAGE_ROOT, stack.upscaled.file), sourceBytes)

    const uploadBytes = await solidPng({ width: 8, height: 8, rgb: [220, 40, 60] })

    const upload = await saveUpload({
      bytes: uploadBytes,
      width: 8,
      height: 8,
      name: 'mask-attached.png',
    })

    const mask = await maskRectPng({
      width: stack.upscaled.width,
      height: stack.upscaled.height,
      rect: { x: 20, y: 20, width: 40, height: 40 },
    })

    const modelBytes = await solidPng({
      width: stack.upscaled.width,
      height: stack.upscaled.height,
      rgb: [20, 200, 40],
    })

    const generationId = randomUUID()

    const record = maskRecord({
      uploadId: upload.id,
      mask,
      maskSourceRecordId: stack.card.recordId,
      attachedTo: { recordId: stack.card.recordId, versionId: stack.upscaled.id },
    })

    const stored = await runJob({ ...record, id: generationId }, modelBytes)
    const [output] = stored.outputs
    const editStack = await readEditStack(stack.card.recordId)

    const failed = editStack?.versions.find((version) => {
      return version.generationId === generationId && version.hidden !== true
    })

    const hidden = editStack?.versions.find((version) => {
      return version.generationId === generationId && version.hidden === true
    })

    expect(stored.status).toBe('failed')
    expect(output).toMatchObject({ status: 'failed', error: MASK_FRAMING_MESSAGE })
    expect(failed).toMatchObject({ status: 'failed', error: MASK_FRAMING_MESSAGE })
    expect(hidden?.status).toBe('completed')
  })
})
