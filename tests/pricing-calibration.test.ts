import { describe, expect, it } from 'vitest'

import { PRICING_VERSION } from '@/core/constants'
import {
  costRatioOf,
  lastImageCalibrationActual,
  shouldUseLearnedPrice,
} from '@/core/pricing/calibration'
import type { ImageGenerationInput } from '@/core/schemas/image-record'

import { imagePreset } from './helpers/image-presets'
import { imageRecord } from './helpers/image-record'

function imageInput(overrides: Partial<ImageGenerationInput> = {}): ImageGenerationInput {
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

interface FluxRecordParams {
  id: string
  createdAt?: string
  estimatedUsd?: number
  actualUsd?: number
  pricingVersion?: number
  rateStamp?: string
  input?: Partial<ImageGenerationInput>
}

function fluxRecord(params: FluxRecordParams) {
  const {
    id,
    createdAt = '2026-12-18T04:00:00.000Z',
    estimatedUsd = 0.02,
    actualUsd = 0.03,
    pricingVersion = PRICING_VERSION,
    rateStamp = 'rates-current',
  } = params

  const preset = imagePreset('flux-3-1-image')

  return imageRecord({
    id,
    createdAt,
    updatedAt: createdAt,
    status: 'completed',
    preset: {
      id: preset.id,
      title: preset.title,
      slug: 'black-forest-labs/flux-3-1-image',
    },
    input: imageInput(params.input),
    cost: {
      currency: 'USD',
      unit: 'image',
      estimatedUsd,
      actualUsd,
      priceSource: 'live',
      billed: true,
      pricingVersion,
      rateStamp,
    },
  })
}

describe('learned price threshold', () => {
  it('uses the learned price only beyond ten percent from the formula', () => {
    expect(shouldUseLearnedPrice(1.1, 1)).toBe(false)
    expect(shouldUseLearnedPrice(0.9, 1)).toBe(false)
    expect(shouldUseLearnedPrice(1.11, 1)).toBe(true)
    expect(shouldUseLearnedPrice(0.89, 1)).toBe(true)
    expect(shouldUseLearnedPrice(0.5, null)).toBe(false)
    expect(shouldUseLearnedPrice(0.5, 0)).toBe(false)
  })

  it('computes cost ratios only from positive finite estimates and actuals', () => {
    expect(costRatioOf({ estimatedUsd: 0.02, actualUsd: 0.03 })).toBeCloseTo(1.5)
    expect(costRatioOf({ estimatedUsd: null, actualUsd: 0.03 })).toBeNull()
    expect(costRatioOf({ estimatedUsd: 0.02, actualUsd: 0 })).toBeNull()
  })
})

describe('image calibration lookup', () => {
  it('uses the latest matching run for the signature', () => {
    const preset = imagePreset('flux-3-1-image')
    const wanted = imageInput()

    const records = [
      fluxRecord({
        id: '00000000-0000-4000-8000-000000000301',
        createdAt: '2026-12-18T03:00:00.000Z',
        estimatedUsd: 0.02,
        actualUsd: 0.03,
      }),
      fluxRecord({
        id: '00000000-0000-4000-8000-000000000302',
        createdAt: '2026-12-18T04:00:00.000Z',
        estimatedUsd: 0.02,
        actualUsd: 0.034,
      }),
    ]

    expect(
      lastImageCalibrationActual({
        preset,
        input: wanted,
        records,
        rateStamp: 'rates-current',
      }),
    ).toBeCloseTo(0.034)
  })

  it('includes every price criterion in the signature', () => {
    const preset = imagePreset('flux-3-1-image')
    const wanted = imageInput()

    const records = [
      fluxRecord({ id: '00000000-0000-4000-8000-000000000311', input: { aspectRatio: '16:9' } }),
      fluxRecord({ id: '00000000-0000-4000-8000-000000000312', input: { quality: 'low' } }),
      fluxRecord({ id: '00000000-0000-4000-8000-000000000313', input: { background: 'opaque' } }),
      fluxRecord({
        id: '00000000-0000-4000-8000-000000000315',
        input: { prompt: 'a longer prompt' },
      }),
      fluxRecord({ id: '00000000-0000-4000-8000-000000000316', input: { references: ['ref-1'] } }),
      fluxRecord({ id: '00000000-0000-4000-8000-000000000317', input: { resolution: '2K' } }),
    ]

    expect(
      lastImageCalibrationActual({
        preset,
        input: wanted,
        records,
        rateStamp: 'rates-current',
      }),
    ).toBeNull()
  })
})
