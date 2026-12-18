import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import type { ImageRecord } from '@/core/schemas/image-record'
import type * as ImagesModule from '@/server/repos/images'
import type * as SegmenterModule from '@/server/tools/segment/segmenter'

const HOME_MODELS = path.join(os.userInfo().homedir, '.unplatform-ai', 'models')
const MODELS_READY = existsSync(path.join(HOME_MODELS, 'sam2-base', '.installed.json'))
const ROOT = path.join(os.tmpdir(), `sam2-preprocess-${process.pid}-${Date.now()}`)
const PREVIOUS_ROOT = process.env.STORAGE_ROOT

process.env.STORAGE_ROOT = ROOT

const FIXTURE_URL = new URL('./fixtures/sam2/segment-1360x768.png', import.meta.url)
const EXPECTED_URL = new URL('./fixtures/sam2/segment-1360x768-mask.png', import.meta.url)

let images: typeof ImagesModule
let segmenter: typeof SegmenterModule

function seedRecord(params: { recordId: string; outputId: string; file: string }): ImageRecord {
  const { recordId, outputId, file } = params
  const now = new Date().toISOString()

  return {
    id: recordId,
    createdAt: now,
    updatedAt: now,
    status: 'completed',
    provider: 'openrouter',
    preset: { id: 'mock', title: 'Mock', slug: 'mock' },
    input: {
      presetId: 'mock',
      prompt: 'a dark disc on a light background',
      count: 1,
      aspectRatio: '16:9',
      resolution: null,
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
        width: 1360,
        height: 768,
        bytes: 0,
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
      priceSource: 'mock',
      billed: true,
    },
  }
}

async function seedFixture(): Promise<{ recordId: string; outputId: string }> {
  const fixture = await fs.readFile(FIXTURE_URL)
  const recordId = randomUUID()
  const outputId = randomUUID()
  const file = `${recordId}-0.png`

  await fs.mkdir(path.join(ROOT, 'images'), { recursive: true })
  await fs.writeFile(path.join(ROOT, 'images', file), fixture)
  await images.saveImage(seedRecord({ recordId, outputId, file }))

  return { recordId, outputId }
}

async function readMask(source: Buffer): Promise<Buffer> {
  const { data } = await sharp(source)
    .removeAlpha()
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true })

  return data
}

function iou(actual: Buffer, expected: Buffer): number {
  let intersection = 0
  let union = 0

  for (const [index, element] of expected.entries()) {
    const isActual = (actual[index] ?? 0) > 127
    const isExpected = (element ?? 0) > 127

    if (isActual && isExpected) {
      intersection += 1
    }

    if (isActual || isExpected) {
      union += 1
    }
  }

  return union === 0 ? 0 : intersection / union
}

beforeAll(async () => {
  await fs.mkdir(ROOT, { recursive: true })

  if (MODELS_READY) {
    await fs.symlink(HOME_MODELS, path.join(ROOT, 'models'))
  }

  images = await import('@/server/repos/images')
  segmenter = await import('@/server/tools/segment/segmenter')
})

afterAll(async () => {
  process.env.STORAGE_ROOT = PREVIOUS_ROOT

  await fs.rm(ROOT, { recursive: true, force: true })
})

describe.skipIf(!MODELS_READY)('SAM 2 preprocessing', () => {
  it.each(['sam2-tiny', 'sam2-base'])('cuts the disc at 0.85 IoU with %s', async (modelId) => {
    const { recordId, outputId } = await seedFixture()
    const expected = await readMask(await fs.readFile(EXPECTED_URL))

    const result = await segmenter.segmentImage({
      source: { recordKind: 'image', recordId, outputId },
      inputs: { points: [{ x: 560, y: 384, label: 1 }], modelId },
      signal: AbortSignal.timeout(120_000),
    })

    const actual = await readMask(
      Buffer.from(result.mask.replace('data:image/png;base64,', ''), 'base64'),
    )

    const score = iou(actual, expected)

    expect(actual.length).toBe(expected.length)
    expect(score).toBeGreaterThanOrEqual(0.85)
  })
})
