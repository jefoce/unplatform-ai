import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { isNil } from 'lodash-es'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { PRICING_VERSION } from '@/core/constants'
import type { ImageGenerationInput, ImageRecord } from '@/core/schemas/image-record'
import type { priceImage as PriceImage } from '@/server/services/image-price'

import { imagePreset } from './helpers/image-presets'
import { imageRecord } from './helpers/image-record'
import { imageFallbackRateStamp } from './helpers/rate-stamp'
import { required } from './helpers/required'

const ROOT = path.join(os.tmpdir(), `cf-learned-image-fallbacks-${process.pid}-${Date.now()}`)
const IMAGES = path.join(ROOT, 'images')
const PREVIOUS_ROOT = process.env.STORAGE_ROOT

process.env.STORAGE_ROOT = ROOT

let priceImage: typeof PriceImage

async function seedRecord(record: ImageRecord): Promise<void> {
  const { saveImage } = await import('@/server/repos/images')

  await saveImage(record)
}

function fluxInput(overrides: Partial<ImageGenerationInput> = {}): ImageGenerationInput {
  return {
    presetId: 'flux-3-1-image',
    prompt: 'a cat',
    count: 1,
    aspectRatio: '1:1',
    resolution: '1K',
    quality: null,
    background: null,
    references: [],
    seed: null,
    ...overrides,
  }
}

function maskInput(overrides: Partial<ImageGenerationInput> = {}): ImageGenerationInput {
  return fluxInput({
    maskPrimaryImageId: '00000000-0000-4000-8000-000000000101',
    maskRefIds: [],
    ...overrides,
  })
}

const FLUX_FALLBACK_STAMP = imageFallbackRateStamp(imagePreset('flux-3-1-image'))

interface FluxRecordParams {
  id: string
  createdAt: string
  actualUsd: number
  input?: Partial<ImageGenerationInput>
}

function fluxRecord(params: FluxRecordParams): ImageRecord {
  const { id, createdAt, actualUsd, input } = params

  return imageRecord({
    id,
    createdAt,
    updatedAt: createdAt,
    status: 'completed',
    preset: {
      id: 'flux-3-1-image',
      title: 'FLUX 3.1 Image',
      slug: 'black-forest-labs/flux-3-1-image',
    },
    input: { presetId: 'flux-3-1-image', ...input },
    cost: {
      currency: 'USD',
      unit: 'image',
      estimatedUsd: 0.01,
      actualUsd,
      priceSource: 'fallback',
      billed: true,
      pricingVersion: PRICING_VERSION,
      rateStamp: FLUX_FALLBACK_STAMP,
    },
  })
}

interface SeedRow {
  actualUsd: number
  input?: Partial<ImageGenerationInput>
}

interface FallbackRow {
  name: string
  seeds: readonly SeedRow[]
  input?: Partial<ImageGenerationInput>
  usd: number | null
  isLearned?: boolean
}

const REF = '00000000-0000-4000-8000-000000000113'
const REFS = [REF, '00000000-0000-4000-8000-000000000114', '00000000-0000-4000-8000-000000000115']

function seed(actualUsd: number, input: Partial<ImageGenerationInput> = {}): SeedRow {
  return { actualUsd, input: maskInput(input) }
}

async function seedFallback(seeds: readonly SeedRow[]): Promise<void> {
  let index = 0

  for (const row of seeds) {
    index += 1

    const id = `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`
    const createdAt = `2026-12-13T${String(index).padStart(2, '0')}:00:00.000Z`

    await seedRecord(fluxRecord({ ...row, id, createdAt }))
  }
}

const FALLBACK_ROWS: readonly FallbackRow[] = [
  {
    name: 'keeps the formula without an exact mask recipe match',
    seeds: [
      seed(0.04, { resolution: '2K' }),
      seed(0.015, { maskRefIds: [REF] }),
      seed(0.02, { maskRefIds: REFS }),
    ],
    usd: 0.0225,
    isLearned: false,
  },
  { name: 'scales count', seeds: [seed(0.06, { count: 4 })], input: { count: 1 }, usd: 0.015 },
  {
    name: 'keeps the formula across another size',
    seeds: [seed(0.06, { resolution: '2K' })],
    usd: 0.0225,
    isLearned: false,
  },
  {
    name: 'keeps the formula when size and count differ',
    seeds: [seed(0.12, { resolution: '2K', count: 2 })],
    input: { count: 1 },
    usd: 0.0225,
    isLearned: false,
  },
  {
    name: 'keeps the output line without a mask run',
    seeds: [{ actualUsd: 0.01 }],
    usd: 0.0225,
    isLearned: false,
  },
]

beforeAll(async () => {
  const priceModule = await import('@/server/services/image-price')

  priceImage = priceModule.priceImage
})

beforeEach(async () => {
  const { deleteImageFiles, listImages } = await import('@/server/repos/images')

  for (const record of await listImages()) {
    await deleteImageFiles(record.id)
  }

  await fs.rm(ROOT, { recursive: true, force: true })
  await fs.mkdir(IMAGES, { recursive: true })
})

afterAll(async () => {
  await fs.rm(ROOT, { recursive: true, force: true })

  if (PREVIOUS_ROOT === undefined) {
    delete process.env.STORAGE_ROOT

    return
  }

  process.env.STORAGE_ROOT = PREVIOUS_ROOT
})

describe('learned image price fallbacks', () => {
  it.each(FALLBACK_ROWS)('$name', async (row) => {
    const preset = imagePreset('flux-3-1-image')

    await seedFallback(row.seeds)

    const price = await priceImage({ preset, input: maskInput(row.input) })

    if (isNil(row.usd)) {
      expect(price.quote.usd).toBeNull()
      expect(price.estimatedUsd).toBeNull()
      expect(price.quote.isLearned).toBe(false)
      expect(price.priceSource).toBe('unknown')

      return
    }

    expect(required(price.quote.usd, 'usd')).toBeCloseTo(row.usd)
    expect(price.estimatedUsd).toBeCloseTo(row.usd)
    expect(price.quote.isLearned).toBe(row.isLearned ?? true)
    expect(price.priceSource).toBe('fallback')
  })
})
