import { createHash, randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'
import sharp from 'sharp'
import { describe, expect, it } from 'vitest'

import {
  type ImageRecord,
  ImageRecordSchema,
  type ImageSavedOutput,
  isAttachedImage,
} from '@/core/schemas/image-record'
import { readEditStack } from '@/server/repos/edit-stacks'
import { getImage, listImages, listVisibleImages, saveImage } from '@/server/repos/images'
import { saveFileUpload } from '@/server/repos/uploads'
import { deleteImage, discardAttachedImage } from '@/server/services/image-actions'
import { attachedToOf } from '@/server/services/image-create'
import { appendMaskResultVersion } from '@/server/tools/mask/generated'

import { createThreeVersionStack } from './helpers/edit-version-fixtures'

interface RecordParams {
  id?: string
  attachedTo?: ImageRecord['attachedTo']
  outputs?: ImageRecord['outputs']
  status?: ImageRecord['status']
}

function imageRecord(params: RecordParams = {}): ImageRecord {
  const { id = randomUUID(), attachedTo, outputs = [], status = 'completed' } = params

  return {
    id,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    status,
    provider: 'openrouter',
    preset: { id: 'mock', title: 'Mock', slug: 'mock' },
    attachedTo,
    input: {
      presetId: 'mock',
      prompt: 'a cat',
      count: 1,
      aspectRatio: '1:1',
      resolution: null,
      quality: null,
      background: null,
      references: [],
      seed: null,
    },
    outputs,
    seedUsed: null,
    cost: {
      currency: 'USD',
      unit: 'image',
      estimatedUsd: 0.5,
      actualUsd: 0.5,
      priceSource: 'mock',
      billed: true,
    },
  }
}

function savedOutput(recordId: string): ImageSavedOutput {
  return {
    id: randomUUID(),
    index: 0,
    status: 'saved',
    file: `${recordId}-0.png`,
    mediaType: 'image/png',
    width: 8,
    height: 8,
    bytes: 8,
    favorite: false,
    seed: null,
  }
}

async function pngBytes(): Promise<Buffer> {
  return sharp({
    create: {
      width: 8,
      height: 8,
      channels: 4,
      background: { r: 220, g: 40, b: 60, alpha: 1 },
    },
  })
    .png()
    .toBuffer()
}

async function exists(file: string): Promise<boolean> {
  try {
    await fs.stat(file)

    return true
  } catch {
    return false
  }
}

describe('the attached mask record', () => {
  it('keeps the source record and version in the schema', () => {
    const record = imageRecord({
      attachedTo: { recordId: randomUUID(), versionId: 'version-1' },
    })

    expect(ImageRecordSchema.parse(record).attachedTo).toEqual(record.attachedTo)
    expect(isAttachedImage(record)).toBe(true)
    expect(isAttachedImage(imageRecord())).toBe(false)
  })

  it('derives the attachment from a record version primary', async () => {
    const recordId = randomUUID()

    const attached = await attachedToOf({
      ...imageRecord().input,
      maskSourceRecordId: recordId,
      maskDoc: {
        schemaVersion: 2,
        primaryImageId: 'primary',
        primaryVersionId: 'version-1',
        areas: [],
      },
    })

    expect(attached).toEqual({ recordId, versionId: 'version-1' })
  })

  it('keeps an upload primary out of the attachment', async () => {
    expect(await attachedToOf(imageRecord().input)).toBeUndefined()
  })

  it('lists attached records out of History but keeps them for spend', async () => {
    const sourceId = randomUUID()

    const attached = imageRecord({
      attachedTo: { recordId: sourceId, versionId: 'version-1' },
    })

    const plain = imageRecord()

    await saveImage(attached)
    await saveImage(plain)

    const all = await listImages()
    const visible = await listVisibleImages()

    expect(
      all.map((record) => {
        return record.id
      }),
    ).toContain(attached.id)

    expect(
      visible.map((record) => {
        return record.id
      }),
    ).not.toContain(attached.id)

    expect(
      visible.map((record) => {
        return record.id
      }),
    ).toContain(plain.id)
  })

  it('lists an active or failed mask run so its card shows', async () => {
    const sourceId = randomUUID()

    const running = imageRecord({
      status: 'submitting',
      attachedTo: { recordId: sourceId, versionId: 'version-1' },
    })

    const failed = imageRecord({
      status: 'failed',
      attachedTo: { recordId: sourceId, versionId: 'version-1' },
    })

    await saveImage(running)
    await saveImage(failed)

    const visibleIds = (await listVisibleImages()).map((record) => {
      return record.id
    })

    expect(visibleIds).toContain(running.id)
    expect(visibleIds).toContain(failed.id)
  })
})

describe('mask versions written into the source record', () => {
  it('stores the generation and parent on every mask version', async () => {
    const root = process.env.STORAGE_ROOT ?? ''
    const { card, upscaled } = await createThreeVersionStack(root)
    const bytes = await pngBytes()

    const upload = await saveFileUpload({
      bytes,
      originalName: 'mask.png',
      sha256: createHash('sha256').update(bytes).digest('hex'),
      width: 8,
      height: 8,
    })

    const generationId = randomUUID()

    const first = await appendMaskResultVersion({
      recordId: card.recordId,
      uploadId: upload.id,
      generationId,
      sourceVersionId: upscaled.id,
      composite: bytes,
      masks: [bytes],
    })

    const second = await appendMaskResultVersion({
      recordId: card.recordId,
      uploadId: upload.id,
      generationId,
      sourceVersionId: upscaled.id,
      composite: bytes,
      masks: [bytes],
    })

    const stack = await readEditStack(card.recordId)

    if (isNil(stack)) {
      throw new Error('Expected the source stack')
    }

    const visible = stack.versions.filter((version) => {
      return version.id === first.versionId || version.id === second.versionId
    })

    expect(visible).toHaveLength(2)

    expect(
      visible.every((version) => {
        return version.generationId === generationId
      }),
    ).toBe(true)

    expect(
      visible.every((version) => {
        return version.parentId === upscaled.id
      }),
    ).toBe(true)

    expect(stack.coverId).toBe(second.versionId)

    // A mask run writes one visible version and no hidden full output.
    expect(
      stack.versions.some((version) => {
        return version.hidden === true
      }),
    ).toBe(false)
  })
})

describe('deleting attached mask data', () => {
  it('drops the generation media and keeps the cost', async () => {
    const generationId = randomUUID()
    const output = savedOutput(generationId)
    const file = path.join(process.env.STORAGE_ROOT ?? '', 'images', output.file)

    const record = imageRecord({
      id: generationId,
      attachedTo: { recordId: randomUUID(), versionId: 'version-1' },
      outputs: [output],
    })

    await fs.mkdir(path.dirname(file), { recursive: true })
    await fs.writeFile(file, 'png')
    await saveImage(record)

    await discardAttachedImage(generationId)

    const saved = await getImage(generationId)

    expect(saved?.cost.actualUsd).toBe(0.5)
    expect(saved?.outputs).toEqual([])
    expect(await exists(file)).toBe(false)
  })

  it('deletes attached records with their source record', async () => {
    const source = imageRecord()

    const attached = imageRecord({
      attachedTo: { recordId: source.id, versionId: 'version-1' },
    })

    await saveImage(source)
    await saveImage(attached)

    expect(await deleteImage(source.id)).toBe('deleted')
    expect(await getImage(source.id)).toBeNull()
    expect(await getImage(attached.id)).toBeNull()
  })
})
