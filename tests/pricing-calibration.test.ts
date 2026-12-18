import { describe, expect, it } from 'vitest'

import { getPreset } from '@/core/presets'
import {
  calibrationScaleOf,
  costRatioOf,
  lastImageCalibrationRatio,
  lastVideoCalibrationRatio,
} from '@/core/pricing/calibration'
import type { GenerationInput, GenerationRecord } from '@/core/schemas/generation-record'
import type { ImageGenerationInput } from '@/core/schemas/image-record'
import { priceHint } from '@/features/generator/generate/generate-button-content'

import { record } from './helpers/history'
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
  input?: Partial<ImageGenerationInput>
}

function fluxRecord(params: FluxRecordParams) {
  const {
    id,
    createdAt = '2026-12-18T04:00:00.000Z',
    estimatedUsd = 0.02,
    actualUsd = 0.03,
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
    },
  })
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

interface VideoRecordParams {
  id: string
  createdAt?: string
  estimatedUsd?: number
  actualUsd?: number
  input?: Partial<GenerationInput>
  referenceSeconds?: number
}

function videoRecord(params: VideoRecordParams): GenerationRecord {
  const {
    id,
    createdAt = '2026-12-18T04:00:00.000Z',
    estimatedUsd = 0.5,
    actualUsd = 0.75,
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
    },
  }
}

describe('calibration ratio', () => {
  it('applies ratios outside ten percent and ignores ratios inside', () => {
    expect(calibrationScaleOf(1.5)).toBe(1.5)
    expect(calibrationScaleOf(0.85)).toBe(0.85)
    expect(calibrationScaleOf(0.9)).toBe(1)
    expect(calibrationScaleOf(1.1)).toBe(1)
    expect(calibrationScaleOf(0.95)).toBe(1)
    expect(calibrationScaleOf(null)).toBe(1)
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

    expect(lastImageCalibrationRatio({ preset, input: wanted, records })).toBeCloseTo(1.7)
  })

  it('includes every price criterion in the signature', () => {
    const preset = imagePreset('flux-3-1-image')
    const wanted = imageInput()

    const records = [
      fluxRecord({ id: '00000000-0000-4000-8000-000000000311', input: { aspectRatio: '16:9' } }),
      fluxRecord({ id: '00000000-0000-4000-8000-000000000312', input: { quality: 'low' } }),
      fluxRecord({ id: '00000000-0000-4000-8000-000000000313', input: { background: 'opaque' } }),
      fluxRecord({ id: '00000000-0000-4000-8000-000000000314', input: { count: 2 } }),
      fluxRecord({
        id: '00000000-0000-4000-8000-000000000315',
        input: { prompt: 'a longer prompt' },
      }),
      fluxRecord({ id: '00000000-0000-4000-8000-000000000316', input: { references: ['ref-1'] } }),
      fluxRecord({ id: '00000000-0000-4000-8000-000000000317', input: { resolution: '2K' } }),
    ]

    expect(lastImageCalibrationRatio({ preset, input: wanted, records })).toBeNull()
  })
})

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
      lastVideoCalibrationRatio({
        preset,
        input: videoInput(),
        references,
        frameImages: 0,
        referenceSeconds: 0,
        records,
      }),
    ).toBeCloseTo(1.2)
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
      lastVideoCalibrationRatio({
        preset,
        input: videoInput(),
        references,
        frameImages: 0,
        referenceSeconds: 0,
        records,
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
