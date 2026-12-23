import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { getPreset } from '@/core/presets'
import { lastImageCalibrationActual } from '@/core/pricing/calibration'
import { registerOpenRouterPricing } from '@/server/providers/openrouter/pricing'
import { deleteGenerationFiles, listGenerations, saveGeneration } from '@/server/repos/generations'
import { deleteImageFiles, listImages, saveImage } from '@/server/repos/images'
import { estimateGeneration } from '@/server/services/estimate-generation'
import { priceImage } from '@/server/services/image-price'

import {
  clearPricingRecords,
  fluxMaskInput,
  fluxMaskRecord,
  imageTokenRecord,
  liveStampOf,
  tokenImageInput,
  videoRecord,
} from './helpers/exact-line-fixture'
import { imagePreset } from './helpers/image-presets'
import { videoDraft } from './helpers/pricing-audit'
import { stubSnapshotFetch } from './helpers/pricing-snapshot'
import { required } from './helpers/required'

registerOpenRouterPricing()

beforeEach(async () => {
  stubSnapshotFetch()
  await clearPricingRecords()
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('exact-line pricing ignores learned overrides', () => {
  it('quotes a FLUX 3.1 image high 1K mask from live lines over an old learned record', async () => {
    const preset = imagePreset('flux-3-1-image')
    const input = fluxMaskInput()

    await saveImage(
      fluxMaskRecord({
        actualUsd: 0.015,
        input: { quality: null, prompt: 'old mask run' },
      }),
    )

    const price = await priceImage({ preset, input })

    expect(required(price.quote.usd, 'usd')).toBeCloseTo(0.0225)
    expect(price.estimatedUsd).toBeCloseTo(0.0225)
    expect(price.quote.isLearned).toBe(false)
    expect(price.quote.isApproximate).toBe(false)
    expect(price.priceSource).toBe('live')
  })

  it('keeps the live lines with a matching stamped record whose actual is far lower', async () => {
    const preset = imagePreset('flux-3-1-image')
    const input = fluxMaskInput()
    const rateStamp = await liveStampOf(preset, 'image')

    await saveImage(
      fluxMaskRecord({
        actualUsd: 0.015,
        rateStamp,
        input: { quality: null, prompt: 'old mask run' },
      }),
    )

    const price = await priceImage({ preset, input })

    expect(required(price.quote.usd, 'usd')).toBeCloseTo(0.0225)
    expect(price.quote.isLearned).toBe(false)
    expect(price.quote.isApproximate).toBe(false)
  })
})

describe('learned token prices follow the current rate stamp', () => {
  it('learns a stamped image token record and drops it when the live rate changes', async () => {
    const preset = imagePreset('gemini-2.5-flash-image')
    const input = tokenImageInput()
    const rateStamp = await liveStampOf(preset, 'image')
    const baseline = await priceImage({ preset, input })
    const formulaUsd = required(baseline.quote.usd, 'formula usd')

    expect(baseline.quote.isApproximate).toBe(true)

    await saveImage(imageTokenRecord({ preset, input, actualUsd: formulaUsd * 5, rateStamp }))

    const learned = await priceImage({ preset, input })

    expect(required(learned.quote.usd, 'learned usd')).toBeCloseTo(formulaUsd * 5)
    expect(learned.quote.isLearned).toBe(true)

    await deleteImageFiles((await listImages())[0]?.id ?? '')

    await saveImage(
      imageTokenRecord({
        preset,
        input,
        actualUsd: formulaUsd * 5,
        rateStamp: 'stale-live-rate-stamp',
      }),
    )

    const changed = await priceImage({ preset, input })

    expect(required(changed.quote.usd, 'changed usd')).toBeCloseTo(formulaUsd)
    expect(changed.quote.isLearned).toBe(false)
    expect(changed.quote.isApproximate).toBe(true)
  })

  it('learns a stamped video token record and drops it when the live rate changes', async () => {
    const preset = getPreset('seedance-2.5')
    const draft = videoDraft({ preset, resolution: '720p', duration: 5, quality: null })
    const rateStamp = await liveStampOf(preset, 'video')
    const baseline = await estimateGeneration(draft)
    const formulaUsd = required(baseline.estimatedUsd, 'formula usd')

    expect(baseline.isApproximate).toBe(true)

    await saveGeneration(
      videoRecord({ preset, input: draft.input, actualUsd: formulaUsd * 3, rateStamp }),
    )

    const learned = await estimateGeneration(draft)

    expect(required(learned.estimatedUsd, 'learned usd')).toBeCloseTo(formulaUsd * 3)
    expect(learned.isLearned).toBe(true)

    await deleteGenerationFiles((await listGenerations())[0]?.id ?? '')

    await saveGeneration(
      videoRecord({
        preset,
        input: draft.input,
        actualUsd: formulaUsd * 3,
        rateStamp: 'stale-live-rate-stamp',
      }),
    )

    const changed = await estimateGeneration(draft)

    expect(required(changed.estimatedUsd, 'changed usd')).toBeCloseTo(formulaUsd)
    expect(changed.isLearned).toBe(false)
    expect(changed.isApproximate).toBe(true)
  })

  it('never feeds an unstamped record into an exact-line model', async () => {
    const preset = imagePreset('flux-3-1-image')
    const input = fluxMaskInput()

    await saveImage(fluxMaskRecord({ actualUsd: 0.05, input: { quality: null } }))

    const lesson = lastImageCalibrationActual({
      preset,
      input,
      records: await listImages(),
      rateStamp: await liveStampOf(preset, 'image'),
    })

    expect(lesson).toBeNull()
  })
})
