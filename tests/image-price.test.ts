/* eslint-disable max-lines, max-lines-per-function -- calibration lookup cases share one flux fixture */

import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { PRICING_VERSION } from '@/core/constants'
import type { ImagePreset } from '@/core/presets/image/types'
import { lastImageCalibrationActual } from '@/core/pricing/calibration'
import { imagePriceSignature } from '@/core/pricing/learned'
import type { ImageGenerationInput, ImageRecord } from '@/core/schemas/image-record'
import type { priceImage as PriceImage } from '@/server/services/image-price'

import { imagePreset } from './helpers/image-presets'
import { imageRecord } from './helpers/image-record'
import { imageFallbackRateStamp } from './helpers/rate-stamp'

const ROOT = path.join(os.tmpdir(), `cf-image-price-${process.pid}-${Date.now()}`)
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

const FLUX_FALLBACK_STAMP = imageFallbackRateStamp(imagePreset('flux-3-1-image'))

interface FluxRecordParams {
  id: string
  createdAt?: string
  actualUsd: number
  estimatedUsd?: number
  pricingVersion?: number
  rateStamp?: string
  input?: Partial<ImageGenerationInput>
}

function fluxRecord(params: FluxRecordParams): ImageRecord {
  const {
    id,
    createdAt = '2026-12-13T10:00:00.000Z',
    actualUsd,
    estimatedUsd = 0.01,
    pricingVersion = PRICING_VERSION,
    rateStamp = FLUX_FALLBACK_STAMP,
    input,
  } = params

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
      estimatedUsd,
      actualUsd,
      priceSource: 'fallback',
      billed: true,
      pricingVersion,
      rateStamp,
    },
  })
}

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

describe('image calibration lookup', () => {
  it('scales a matching image recipe by image count', () => {
    const preset = imagePreset('flux-3-1-image')

    const records = [
      fluxRecord({
        id: '00000000-0000-4000-8000-000000000321',
        actualUsd: 0.06,
        input: { count: 4 },
      }),
    ]

    expect(
      lastImageCalibrationActual({
        preset,
        input: fluxInput({ count: 2 }),
        records,
        rateStamp: FLUX_FALLBACK_STAMP,
      }),
    ).toBeCloseTo(0.03)
  })

  it('keeps high and low quality apart and matches unset quality to default high', () => {
    const preset = imagePreset('flux-3-1-image')
    const unset = imagePriceSignature({ preset, input: fluxInput({ quality: null }) })
    const high = imagePriceSignature({ preset, input: fluxInput({ quality: 'high' }) })
    const low = imagePriceSignature({ preset, input: fluxInput({ quality: 'low' }) })
    const withRef = imagePriceSignature({ preset, input: fluxInput({ references: ['ref-1'] }) })

    const records = [
      fluxRecord({
        id: '00000000-0000-4000-8000-000000000322',
        actualUsd: 0.03,
        input: { quality: 'high' },
      }),
      fluxRecord({
        id: '00000000-0000-4000-8000-000000000323',
        actualUsd: 0.015,
        input: { quality: 'low' },
      }),
    ]

    expect(unset.quality).toBe('high')
    expect(unset).toEqual(high)
    expect(unset).not.toEqual(low)
    expect(unset.references).toBe(0)
    expect(withRef.references).toBe(1)

    expect(
      lastImageCalibrationActual({
        preset,
        input: fluxInput({ quality: 'high' }),
        records,
        rateStamp: FLUX_FALLBACK_STAMP,
      }),
    ).toBeCloseTo(0.03)

    expect(
      lastImageCalibrationActual({
        preset,
        input: fluxInput({ quality: 'low' }),
        records,
        rateStamp: FLUX_FALLBACK_STAMP,
      }),
    ).toBeCloseTo(0.015)

    const unsetRecords = [
      fluxRecord({
        id: '00000000-0000-4000-8000-000000000324',
        actualUsd: 0.0225,
        input: { quality: null },
      }),
    ]

    expect(
      lastImageCalibrationActual({
        preset,
        input: fluxInput({ quality: 'high' }),
        records: unsetRecords,
        rateStamp: FLUX_FALLBACK_STAMP,
      }),
    ).toBeCloseTo(0.0225)

    expect(
      lastImageCalibrationActual({
        preset,
        input: fluxInput({ quality: 'low' }),
        records: unsetRecords,
        rateStamp: FLUX_FALLBACK_STAMP,
      }),
    ).toBeNull()
  })
})

interface LearnedRow {
  name: string
  actualUsd: number
  pricingVersion: number
  usd: number
  isLearned: boolean
}

const LEARNED_ROWS: readonly LearnedRow[] = [
  {
    name: 'ignores an older pricing version',
    actualUsd: 0.03375,
    pricingVersion: 0,
    usd: 0.0225,
    isLearned: false,
  },
  {
    name: 'keeps the formula within ten percent',
    actualUsd: 0.024,
    pricingVersion: PRICING_VERSION,
    usd: 0.0225,
    isLearned: false,
  },
  {
    name: 'keeps the formula at exactly ten percent',
    actualUsd: 0.025,
    pricingVersion: PRICING_VERSION,
    usd: 0.0225,
    isLearned: false,
  },
  {
    name: 'uses a far actual charge as the learned total with no list strike',
    actualUsd: 0.03375,
    pricingVersion: PRICING_VERSION,
    usd: 0.03375,
    isLearned: true,
  },
]

describe('learned image price', () => {
  it.each(LEARNED_ROWS)('$name', async (row) => {
    const preset: ImagePreset = imagePreset('flux-3-1-image')

    await seedRecord(
      fluxRecord({
        id: '00000000-0000-4000-8000-000000000201',
        actualUsd: row.actualUsd,
        pricingVersion: row.pricingVersion,
      }),
    )

    const price = await priceImage({ preset, input: fluxInput() })

    expect(price.quote.usd).toBeCloseTo(row.usd)
    expect(price.quote.listUsd).toBeCloseTo(row.usd)
    expect(price.estimatedUsd).toBeCloseTo(row.usd)
    expect(price.quote.isLearned).toBe(row.isLearned)
  })

  it('keeps the old fallback sequence without scaling the FLUX formula by ratio', async () => {
    const preset: ImagePreset = imagePreset('flux-3-1-image')

    await seedRecord(
      fluxRecord({
        id: '00000000-0000-4000-8000-000000000213',
        actualUsd: 0.0225,
        pricingVersion: 0,
        input: { quality: null },
      }),
    )

    const high = await priceImage({ preset, input: fluxInput({ quality: 'high' }) })
    const low = await priceImage({ preset, input: fluxInput({ quality: 'low' }) })

    expect(high.quote.usd).toBeCloseTo(0.0225)
    expect(high.quote.isLearned).toBe(false)
    expect(low.quote.usd).toBeCloseTo(0.01125)
    expect(low.quote.isLearned).toBe(false)
  })
})
