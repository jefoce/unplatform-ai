import { createHash, randomUUID } from 'node:crypto'

import { isNil } from 'lodash-es'
import { describe, expect, it } from 'vitest'

import { type ImageRecord, ImageRecordSchema, isAttachedImage } from '@/core/schemas/image-record'
import { readEditStack } from '@/server/repos/edit-stacks'
import { listImages, listVisibleImages, saveImage } from '@/server/repos/images'
import { saveFileUpload } from '@/server/repos/uploads'
import { attachedToOf } from '@/server/services/image-create'
import { appendMaskResultVersion } from '@/server/tools/mask/generated'

import { createThreeVersionStack } from './helpers/edit-version-fixtures'
import { pngBytes } from './helpers/mask-attached'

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
      pricingVersion: 0,
      currency: 'USD',
      unit: 'image',
      estimatedUsd: 0.5,
      actualUsd: 0.5,
      priceSource: 'mock',
      billed: true,
    },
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

describe('mask full output size', () => {
  it('sizes the full output from the model result, not the source', async () => {
    const root = process.env.STORAGE_ROOT ?? ''
    const { card, upscaled } = await createThreeVersionStack(root)
    const sourceBytes = await pngBytes(8, 8)
    const modelBytes = await pngBytes(4, 4)

    const upload = await saveFileUpload({
      bytes: sourceBytes,
      originalName: 'mask.png',
      sha256: createHash('sha256').update(sourceBytes).digest('hex'),
      width: 8,
      height: 8,
    })

    const appended = await appendMaskResultVersion({
      recordId: card.recordId,
      uploadId: upload.id,
      generationId: randomUUID(),
      sourceVersionId: upscaled.id,
      composite: sourceBytes,
      fullOutput: modelBytes,
      masks: [],
    })

    const stack = await readEditStack(card.recordId)

    if (isNil(stack)) {
      throw new Error('Expected the source stack')
    }

    const visible = stack.versions.find((version) => {
      return version.id === appended.versionId
    })

    const hidden = stack.versions.find((version) => {
      return version.parentId === appended.versionId && version.hidden === true
    })

    expect(visible?.width).toBe(8)
    expect(visible?.height).toBe(8)
    expect(hidden?.width).toBe(4)
    expect(hidden?.height).toBe(4)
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
      fullOutput: bytes,
      masks: [bytes],
    })

    const second = await appendMaskResultVersion({
      recordId: card.recordId,
      uploadId: upload.id,
      generationId,
      sourceVersionId: upscaled.id,
      composite: bytes,
      fullOutput: bytes,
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
        return version.generationId === generationId && version.parentId === upscaled.id
      }),
    ).toBe(true)

    expect(stack.coverId).toBe(second.versionId)

    // Each mask run keeps its raw model output as a hidden child of the edit.
    const hidden = stack.versions.filter((version) => {
      return version.hidden === true
    })

    expect(hidden).toHaveLength(2)

    const visibleIds = new Set(
      visible.map((version) => {
        return version.id
      }),
    )

    expect(
      hidden.every((version) => {
        return version.generationId === generationId && visibleIds.has(version.parentId ?? '')
      }),
    ).toBe(true)
  })
})
