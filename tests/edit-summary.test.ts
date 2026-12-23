import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { isNil } from 'lodash-es'
import sharp from 'sharp'
import { afterAll, describe, expect, it } from 'vitest'

import { THUMB_WIDTH } from '../src/core/constants'
import type { EditStack, EditVersion } from '../src/core/schemas/edit-stack'
import type { ImageRecord } from '../src/core/schemas/image-record'
import { mediaUrl, thumbUrl } from '../src/lib/api/media-urls'
import { imageItems } from '../src/lib/feed/output-items'

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'upai-edit-summary-'))

process.env.STORAGE_ROOT = root

const edits = await import('../src/server/repos/edit-stacks')
const summary = await import('../src/server/edits/record-summary')
const images = await import('../src/server/repos/images')
const paths = await import('../src/server/paths')
const mediaRef = await import('../src/server/fs/media-ref')
const thumbs = await import('../src/server/media/thumbs')

afterAll(async () => {
  await fs.rm(root, { recursive: true, force: true })
})

interface ImageParams {
  id: string
  outputId: string
  file: string
}

function imageRecord(params: ImageParams): ImageRecord {
  const { id, outputId, file } = params

  return {
    id,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    status: 'completed',
    provider: 'openrouter',
    preset: { id: 'gemini-3.1-flash-image', title: 'Nano Banana 2', slug: 'gemini' },
    input: {
      presetId: 'gemini-3.1-flash-image',
      prompt: 'a cat',
      count: 1,
      aspectRatio: '1:1',
      resolution: '1K',
      quality: null,
      background: null,
      references: [],
      seed: null,
    },
    outputs: [
      {
        id: outputId,
        index: 0,
        status: 'saved',
        file,
        mediaType: 'image/png',
        width: 64,
        height: 64,
        bytes: 100,
        favorite: false,
        seed: null,
      },
    ],
    seedUsed: null,
    cost: {
      pricingVersion: 0,
      currency: 'USD',
      unit: 'image',
      estimatedUsd: 0,
      actualUsd: 0,
      priceSource: 'fallback',
      billed: null,
    },
  }
}

interface VersionParams {
  id: string
  file: string
  label: string
  parentId: string | null
}

function editVersion(params: VersionParams): EditVersion {
  const { id, file, label, parentId } = params

  return {
    id,
    parentId,
    toolId: 'upscale',
    file,
    width: 64,
    height: 64,
    hasAlpha: false,
    label,
    createdAt: '2026-01-01T00:00:00.000Z',
    status: 'completed',
  }
}

async function png(params: { file: string; red: number; blue: number }): Promise<void> {
  const { file, red, blue } = params

  await fs.mkdir(path.dirname(file), { recursive: true })

  await sharp({
    create: { width: 64, height: 64, channels: 3, background: { r: red, g: 0, b: blue } },
  })
    .png()
    .toFile(file)
}

interface CoverFixture {
  recordId: string
  coverId: string
  coverRef: string
  baseName: string
  basePath: string
  coverPath: string
}

async function coverFixture(): Promise<CoverFixture> {
  const recordId = randomUUID()
  const outputId = randomUUID()
  const baseName = `${outputId}.png`
  const basePath = path.join(paths.IMAGES_DIR, baseName)
  const rootId = randomUUID()
  const coverId = randomUUID()
  const coverFile = `edits/${recordId}/${coverId}.png`
  const coverPath = path.join(root, coverFile)
  const coverRef = `edits/${recordId}/${coverId}`

  await png({ file: basePath, red: 0, blue: 255 })
  await png({ file: coverPath, red: 255, blue: 0 })
  await images.saveImage(imageRecord({ id: recordId, outputId, file: baseName }))

  const stack: EditStack = {
    recordId,
    coverId,
    versions: [
      editVersion({
        id: rootId,
        file: `images/${baseName}`,
        label: 'Original',
        parentId: null,
      }),
      editVersion({ id: coverId, file: coverFile, label: 'Upscale 4x', parentId: rootId }),
    ],
  }

  await edits.saveEditStack(stack)
  await summary.syncRecordEditSummary(recordId)

  return { recordId, coverId, coverRef, baseName, basePath, coverPath }
}

describe('edit summary sync', () => {
  it('keeps edits count and cover on the record under the lock', async () => {
    const fixture = await coverFixture()
    const stored = await images.loadImage(fixture.recordId)

    expect(stored?.edits).toEqual({
      count: 2,
      coverId: fixture.coverId,
      hasAlpha: false,
      lastVersionAt: '2026-01-01T00:00:00.000Z',
    })

    if (isNil(stored)) {
      throw new Error('image record missing after summary sync')
    }

    const item = imageItems(stored)[0]

    if (isNil(item)) {
      throw new Error('image item missing')
    }

    expect(item.cover).toBe(fixture.coverRef)
    expect(item.versionCount).toBe(2)

    expect(item.thumbSrc).toBe(
      thumbUrl({ ref: fixture.coverRef, w: THUMB_WIDTH, v: stored.updatedAt }),
    )

    expect(item.mediaSrc).toBe(mediaUrl(fixture.coverRef))
  })

  it('renders the cover file, not the base file, for the feed thumb', async () => {
    const fixture = await coverFixture()
    const cover = await mediaRef.resolveMediaRef(['edits', fixture.recordId, fixture.coverId])
    const base = await mediaRef.resolveMediaRef(['images', fixture.baseName])

    expect(cover.absolutePath).toBe(fixture.coverPath)
    expect(cover.kind).toBe('image')

    const coverThumb = await thumbFor({
      ref: fixture.coverRef,
      absolutePath: cover.absolutePath,
    })

    const baseThumb = await thumbFor({
      ref: `images/${fixture.baseName}`,
      absolutePath: base.absolutePath,
    })

    expect(coverThumb.filePath).not.toBe(baseThumb.filePath)

    const coverPixel = await centerPixel(coverThumb.filePath)
    const basePixel = await centerPixel(baseThumb.filePath)

    expect(coverPixel[0] ?? 0).toBeGreaterThan(coverPixel[2] ?? 0)
    expect(basePixel[2] ?? 0).toBeGreaterThan(basePixel[0] ?? 0)
  })

  it('keeps the cover on a failed version and clears when the stack is gone', async () => {
    const recordId = randomUUID()
    const outputId = randomUUID()
    const baseName = `${outputId}.png`
    const coverId = randomUUID()

    const stack: EditStack = {
      recordId,
      coverId,
      versions: [
        editVersion({
          id: coverId,
          file: `images/${baseName}`,
          label: 'Original',
          parentId: null,
        }),
      ],
    }

    await png({ file: path.join(paths.IMAGES_DIR, baseName), red: 0, blue: 255 })
    await images.saveImage(imageRecord({ id: recordId, outputId, file: baseName }))
    await edits.saveEditStack(stack)
    await summary.syncRecordEditSummary(recordId)

    expect((await images.loadImage(recordId))?.edits?.coverId).toBe(coverId)

    await edits.deleteEditStack(recordId)
    await summary.syncRecordEditSummary(recordId)

    expect((await images.loadImage(recordId))?.edits).toBeUndefined()
  })
})

interface ThumbParams {
  ref: string
  absolutePath: string
}

async function thumbFor(params: ThumbParams) {
  const { ref, absolutePath } = params
  const stats = await fs.stat(absolutePath)

  return thumbs.getThumbnail({
    ref,
    absolutePath,
    kind: 'image',
    mtimeMs: stats.mtimeMs,
    width: THUMB_WIDTH,
  })
}

async function centerPixel(file: string): Promise<number[]> {
  const { data, info } = await sharp(file).raw().toBuffer({ resolveWithObject: true })

  const index =
    (Math.floor(info.height / 2) * info.width + Math.floor(info.width / 2)) * info.channels

  return Array.from({ length: info.channels }, (_, offset) => {
    return data[index + offset] ?? 0
  })
}
