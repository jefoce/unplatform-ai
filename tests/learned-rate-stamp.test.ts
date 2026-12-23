import { randomUUID } from 'node:crypto'

import { describe, expect, it } from 'vitest'

import { PRICING_VERSION } from '@/core/constants'
import type { MediaKindCounts } from '@/core/media/media-types'
import { getPreset } from '@/core/presets'
import { lastImageCalibrationActual, lastVideoCalibrationActual } from '@/core/pricing/calibration'
import { GenerationRecordSchema } from '@/core/schemas/generation-record'
import { ImageRecordSchema } from '@/core/schemas/image-record'

import {
  fluxMaskInput,
  fluxMaskRecord,
  imageTokenRecord,
  tokenImageInput,
  videoRecord,
} from './helpers/exact-line-fixture'
import { imagePreset } from './helpers/image-presets'
import { imageRecord } from './helpers/image-record'
import { videoDraft } from './helpers/pricing-audit'
import { storedRecord } from './helpers/stored-record'

const REFERENCES: MediaKindCounts = { image: 0, video: 0, audio: 0 }

describe('rate stamp validation for image calibration lookups', () => {
  it('requires a matching stamp for exact-line image records', () => {
    const preset = imagePreset('flux-3-1-image')
    const input = fluxMaskInput()
    const stamped = fluxMaskRecord({ actualUsd: 0.05, rateStamp: 'rates-a' })
    const unstamped = fluxMaskRecord({ actualUsd: 0.05 })
    const wanted = { preset, input, rateStamp: 'rates-a' }

    expect(lastImageCalibrationActual({ ...wanted, records: [stamped] })).toBeCloseTo(0.05)

    expect(
      lastImageCalibrationActual({ ...wanted, rateStamp: 'rates-b', records: [stamped] }),
    ).toBeNull()

    expect(lastImageCalibrationActual({ ...wanted, records: [unstamped] })).toBeNull()

    expect(
      lastImageCalibrationActual({ ...wanted, rateStamp: null, records: [stamped] }),
    ).toBeNull()
  })

  it('keeps legacy unstamped token image records and stamps token records', () => {
    const preset = imagePreset('gemini-2.5-flash-image')
    const input = tokenImageInput()
    const unstamped = imageTokenRecord({ preset, input, actualUsd: 0.05 })

    const stamped = imageTokenRecord({
      preset,
      input,
      actualUsd: 0.05,
      rateStamp: 'rates-a',
    })

    expect(
      lastImageCalibrationActual({ preset, input, records: [unstamped], rateStamp: null }),
    ).toBeCloseTo(0.05)

    expect(
      lastImageCalibrationActual({ preset, input, records: [unstamped], rateStamp: 'rates-a' }),
    ).toBeCloseTo(0.05)

    expect(
      lastImageCalibrationActual({ preset, input, records: [stamped], rateStamp: 'rates-a' }),
    ).toBeCloseTo(0.05)

    expect(
      lastImageCalibrationActual({ preset, input, records: [stamped], rateStamp: 'rates-b' }),
    ).toBeNull()

    expect(
      lastImageCalibrationActual({ preset, input, records: [stamped], rateStamp: null }),
    ).toBeNull()
  })
})

describe('rate stamp validation for video calibration lookups', () => {
  it('requires a matching stamp for exact-line video records', () => {
    const preset = getPreset('wan-3.0')
    const draft = videoDraft({ preset, resolution: '720p', duration: 5, quality: null })

    const base = {
      preset,
      input: draft.input,
      references: REFERENCES,
      frameImages: 0,
      referenceSeconds: 0,
    }

    const stamped = videoRecord({
      preset,
      input: draft.input,
      actualUsd: 0.5,
      rateStamp: 'rates-a',
    })

    const unstamped = videoRecord({ preset, input: draft.input, actualUsd: 0.5 })

    expect(
      lastVideoCalibrationActual({ ...base, records: [stamped], rateStamp: 'rates-a' }),
    ).toBeCloseTo(0.5)

    expect(
      lastVideoCalibrationActual({ ...base, records: [stamped], rateStamp: 'rates-b' }),
    ).toBeNull()

    expect(
      lastVideoCalibrationActual({ ...base, records: [unstamped], rateStamp: 'rates-a' }),
    ).toBeNull()
  })

  it('keeps legacy unstamped token video records and stamps token records', () => {
    const preset = getPreset('seedance-2.5')
    const draft = videoDraft({ preset, resolution: '720p', duration: 5, quality: null })

    const base = {
      preset,
      input: draft.input,
      references: REFERENCES,
      frameImages: 0,
      referenceSeconds: 0,
    }

    const unstamped = videoRecord({ preset, input: draft.input, actualUsd: 0.5 })

    const stamped = videoRecord({
      preset,
      input: draft.input,
      actualUsd: 0.5,
      rateStamp: 'rates-a',
    })

    expect(
      lastVideoCalibrationActual({ ...base, records: [unstamped], rateStamp: null }),
    ).toBeCloseTo(0.5)

    expect(
      lastVideoCalibrationActual({ ...base, records: [stamped], rateStamp: 'rates-a' }),
    ).toBeCloseTo(0.5)

    expect(
      lastVideoCalibrationActual({ ...base, records: [stamped], rateStamp: 'rates-b' }),
    ).toBeNull()
  })
})

describe('rate stamp schema compatibility', () => {
  it('keeps old records without a stamp parseable and preserves a stamp when present', () => {
    const imageOld = ImageRecordSchema.parse(
      imageRecord({
        cost: {
          currency: 'USD',
          unit: 'image',
          estimatedUsd: 0.0225,
          actualUsd: 0.0225,
          priceSource: 'live',
          billed: true,
          pricingVersion: PRICING_VERSION,
        },
      }),
    )

    expect(imageOld.cost.rateStamp).toBeUndefined()

    const imageStamped = ImageRecordSchema.parse(
      imageRecord({
        cost: {
          currency: 'USD',
          unit: 'image',
          estimatedUsd: 0.0225,
          actualUsd: 0.0225,
          priceSource: 'live',
          billed: true,
          pricingVersion: PRICING_VERSION,
          rateStamp: 'stamp-a',
        },
      }),
    )

    expect(imageStamped.cost.rateStamp).toBe('stamp-a')

    const generation = storedRecord(randomUUID())
    const generationOld = GenerationRecordSchema.parse(generation)

    expect(generationOld.cost.rateStamp).toBeUndefined()

    const generationStamped = GenerationRecordSchema.parse({
      ...generation,
      cost: { ...generation.cost, rateStamp: 'stamp-b' },
    })

    expect(generationStamped.cost.rateStamp).toBe('stamp-b')
  })
})
