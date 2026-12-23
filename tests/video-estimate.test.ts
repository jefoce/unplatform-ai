import { describe, expect, it } from 'vitest'

import { PRICING_VERSION } from '@/core/constants'
import { getPreset } from '@/core/presets'
import { lastVideoCalibrationActual } from '@/core/pricing/calibration'
import type { Quote } from '@/core/pricing/types'
import type { GenerationInput, GenerationRecord } from '@/core/schemas/generation-record'
import { videoEstimateResult } from '@/server/services/estimate-result'

import { record } from './helpers/history'

const QUOTE: Quote = {
  perUnit: 0.1,
  total: 0.5,
  isApproximate: true,
  unit: 'second',
  source: 'live',
}

function videoInput(overrides: Partial<GenerationInput> = {}): GenerationInput {
  return {
    presetId: 'seedance-2.5',
    tab: 'frames',
    prompt: 'a cat',
    audio: true,
    duration: 5,
    aspectRatio: '16:9',
    resolution: '720p',
    quality: null,
    frames: { start: null, end: null },
    references: [],
    seed: null,
    ...overrides,
  }
}

function videoRecord(pricingVersion: number): GenerationRecord {
  const base = record('00000000-0000-4000-8000-000000000401')

  return {
    ...base,
    preset: {
      id: 'seedance-2.5',
      title: 'Seedance 2.5',
      slug: 'bytedance/seedance-2.5',
    },
    input: videoInput(),
    inputsSnapshot: {},
    cost: {
      ...base.cost,
      estimatedUsd: 0.5,
      actualUsd: 0.75,
      pricingVersion,
    },
  }
}

describe('video estimate result', () => {
  it('uses the learned total and derives the per-second price from duration', () => {
    const result = videoEstimateResult({
      estimate: QUOTE,
      list: { ...QUOTE, total: 0.6 },
      learnedUsd: 0.75,
      duration: 5,
      discountPct: 0.2,
      referenceSeconds: 0,
    })

    expect(result).toEqual({
      estimatedUsd: 0.75,
      listUsd: 0.75,
      pricePerSec: 0.15,
      priceSource: 'live',
      discount: 0,
      referenceSeconds: 0,
      isApproximate: false,
      isLearned: true,
    })
  })

  it('keeps the formula total, list and discount without a learned charge', () => {
    const result = videoEstimateResult({
      estimate: QUOTE,
      list: { ...QUOTE, total: 0.4 },
      learnedUsd: null,
      duration: 5,
      discountPct: 0.2,
      referenceSeconds: 0,
    })

    expect(result).toEqual({
      estimatedUsd: 0.5,
      listUsd: 0.4,
      pricePerSec: 0.1,
      priceSource: 'live',
      discount: 0.2,
      referenceSeconds: 0,
      isApproximate: true,
      isLearned: false,
    })
  })
})

describe('video calibration lookup', () => {
  it('ignores older pricing versions and uses the current actual', () => {
    const preset = getPreset('seedance-2.5')
    const references = { image: 0, video: 0, audio: 0 }

    const params = {
      preset,
      input: videoInput(),
      references,
      frameImages: 0,
      referenceSeconds: 0,
      rateStamp: null,
    }

    expect(
      lastVideoCalibrationActual({ ...params, records: [videoRecord(PRICING_VERSION - 1)] }),
    ).toBeNull()

    expect(
      lastVideoCalibrationActual({ ...params, records: [videoRecord(PRICING_VERSION)] }),
    ).toBeCloseTo(0.75)
  })
})
