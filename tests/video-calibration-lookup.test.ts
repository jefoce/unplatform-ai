import { describe, expect, it } from 'vitest'

import { PRICING_VERSION } from '@/core/constants'
import { getPreset } from '@/core/presets'
import { lastVideoCalibrationActual } from '@/core/pricing/calibration'
import type { GenerationInput, GenerationRecord } from '@/core/schemas/generation-record'
import { priceHint } from '@/features/shared/generate-button-content'

import { record } from './helpers/history'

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

interface VideoRecordParams {
  id: string
  createdAt?: string
  estimatedUsd?: number
  actualUsd?: number
  input?: Partial<GenerationInput>
  referenceSeconds?: number
  pricingVersion?: number
}

function videoRecord(params: VideoRecordParams): GenerationRecord {
  const {
    id,
    createdAt = '2026-12-18T04:00:00.000Z',
    estimatedUsd = 0.5,
    actualUsd = 0.75,
    pricingVersion = PRICING_VERSION,
  } = params

  const base = record(id)

  return {
    ...base,
    createdAt,
    updatedAt: createdAt,
    preset: {
      id: 'seedance-2.5',
      title: 'Seedance 2.5',
      slug: 'bytedance/seedance-2.5',
    },
    input: videoInput(params.input),
    inputsSnapshot: {},
    cost: {
      ...base.cost,
      estimatedUsd,
      actualUsd,
      referenceSeconds: params.referenceSeconds ?? 0,
      pricingVersion,
    },
  }
}

describe('video calibration lookup', () => {
  it('uses the latest matching run for the signature', () => {
    const preset = getPreset('seedance-2.5')
    const references = { image: 0, video: 0, audio: 0 }

    const records = [
      videoRecord({
        id: '00000000-0000-4000-8000-000000000401',
        createdAt: '2026-12-18T03:00:00.000Z',
        estimatedUsd: 0.5,
        actualUsd: 0.75,
      }),
      videoRecord({
        id: '00000000-0000-4000-8000-000000000402',
        createdAt: '2026-12-18T04:00:00.000Z',
        estimatedUsd: 0.5,
        actualUsd: 0.6,
      }),
    ]

    expect(
      lastVideoCalibrationActual({
        preset,
        input: videoInput(),
        references,
        frameImages: 0,
        referenceSeconds: 0,
        records,
        rateStamp: null,
      }),
    ).toBeCloseTo(0.6)
  })

  it('includes every price criterion in the signature and labels learned hints', () => {
    const preset = getPreset('seedance-2.5')
    const references = { image: 0, video: 0, audio: 0 }

    const records = [
      videoRecord({ id: '00000000-0000-4000-8000-000000000411', input: { resolution: '1080p' } }),
      videoRecord({ id: '00000000-0000-4000-8000-000000000412', input: { aspectRatio: '9:16' } }),
      videoRecord({ id: '00000000-0000-4000-8000-000000000413', input: { audio: false } }),
      videoRecord({ id: '00000000-0000-4000-8000-000000000414', input: { duration: 10 } }),
      videoRecord({
        id: '00000000-0000-4000-8000-000000000415',
        input: { frames: { start: 'frame-1', end: null } },
      }),
      videoRecord({
        id: '00000000-0000-4000-8000-000000000416',
        input: { prompt: 'another prompt' },
      }),
    ]

    expect(
      lastVideoCalibrationActual({
        preset,
        input: videoInput(),
        references,
        frameImages: 0,
        referenceSeconds: 0,
        records,
        rateStamp: null,
      }),
    ).toBeNull()

    expect(
      priceHint({ isPriceLoading: false, price: 0.5, isPriceUnknown: false, isLearned: true }),
    ).toBe('Based on your last run')

    expect(
      priceHint({ isPriceLoading: false, price: 0.5, isPriceUnknown: false, isLearned: false }),
    ).toBeNull()
  })
})
