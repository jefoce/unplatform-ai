/* eslint-disable max-lines, max-lines-per-function -- pricing rule cases share one live fixture and record helpers */

import { randomUUID } from 'node:crypto'

import { isNil } from 'lodash-es'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { PRICING_VERSION } from '@/core/constants'
import type { MediaKindCounts } from '@/core/media/media-types'
import { getPreset } from '@/core/presets'
import { primaryBinding } from '@/core/presets/common/bindings'
import type { ImagePreset } from '@/core/presets/image/types'
import type { VideoPreset } from '@/core/presets/video/types'
import { lastImageCalibrationActual, lastVideoCalibrationActual } from '@/core/pricing/calibration'
import type { PriceLine } from '@/core/pricing/line-types'
import { parseImagePricingSkus, parseVideoPricingSkus } from '@/core/pricing/lines'
import {
  type GenerationInput,
  type GenerationRecord,
  GenerationRecordSchema,
} from '@/core/schemas/generation-record'
import {
  type ImageGenerationInput,
  type ImageRecord,
  ImageRecordSchema,
} from '@/core/schemas/image-record'
import { loadLivePricing } from '@/server/pricing/live'
import { registerOpenRouterPricing } from '@/server/providers/openrouter/pricing'
import { deleteGenerationFiles, listGenerations, saveGeneration } from '@/server/repos/generations'
import { deleteImageFiles, listImages, saveImage } from '@/server/repos/images'
import { estimateGeneration } from '@/server/services/estimate-generation'
import { priceImage } from '@/server/services/image-price'

import { imagePreset } from './helpers/image-presets'
import { imageRecord } from './helpers/image-record'
import { imageGenerationInput, PROMPT_CHARS, videoDraft } from './helpers/pricing-audit'
import { stubSnapshotFetch } from './helpers/pricing-snapshot'
import { testRateStampOf } from './helpers/rate-stamp'
import { required } from './helpers/required'
import { storedRecord } from './helpers/stored-record'

registerOpenRouterPricing()

beforeEach(async () => {
  stubSnapshotFetch()

  for (const record of await listImages()) {
    await deleteImageFiles(record.id)
  }

  for (const record of await listGenerations()) {
    await deleteGenerationFiles(record.id)
  }
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function fluxMaskInput(overrides: Partial<ImageGenerationInput> = {}): ImageGenerationInput {
  return {
    presetId: 'flux-3-1-image',
    prompt: 'a cat',
    count: 1,
    aspectRatio: '1:1',
    resolution: '1K',
    quality: 'high',
    background: null,
    references: [],
    seed: null,
    maskPrimaryImageId: '00000000-0000-4000-8000-000000000101',
    maskRefIds: [],
    ...overrides,
  }
}

function tokenImageInput(overrides: Partial<ImageGenerationInput> = {}): ImageGenerationInput {
  return {
    presetId: 'gemini-2.5-flash-image',
    prompt: 'a cat',
    count: 1,
    aspectRatio: '1:1',
    resolution: null,
    quality: null,
    background: null,
    references: [],
    seed: null,
    ...overrides,
  }
}

function fluxMaskRecord(params: {
  actualUsd: number
  rateStamp?: string
  input?: Partial<ImageGenerationInput>
}): ImageRecord {
  const preset = imagePreset('flux-3-1-image')

  return imageRecord({
    id: randomUUID(),
    createdAt: '2026-12-20T00:00:00.000Z',
    updatedAt: '2026-12-20T00:00:00.000Z',
    status: 'completed',
    preset: {
      id: preset.id,
      title: preset.title,
      slug: primaryBinding(preset).modelId,
    },
    input: fluxMaskInput(params.input),
    cost: {
      currency: 'USD',
      unit: 'image',
      estimatedUsd: 0.01,
      actualUsd: params.actualUsd,
      priceSource: 'fallback',
      billed: true,
      pricingVersion: PRICING_VERSION,
      ...(isNil(params.rateStamp) ? {} : { rateStamp: params.rateStamp }),
    },
  })
}

function imageTokenRecord(params: {
  preset: ImagePreset
  input: ImageGenerationInput
  actualUsd: number
  rateStamp?: string
}): ImageRecord {
  const { preset, input, actualUsd, rateStamp } = params

  return imageRecord({
    id: randomUUID(),
    createdAt: '2026-12-20T00:00:00.000Z',
    updatedAt: '2026-12-20T00:00:00.000Z',
    status: 'completed',
    preset: {
      id: preset.id,
      title: preset.title,
      slug: primaryBinding(preset).modelId,
    },
    input,
    cost: {
      currency: 'USD',
      unit: 'token',
      estimatedUsd: 0.01,
      actualUsd,
      priceSource: 'live',
      billed: true,
      pricingVersion: PRICING_VERSION,
      ...(isNil(rateStamp) ? {} : { rateStamp }),
    },
  })
}

async function liveLinesOf(
  preset: ImagePreset | VideoPreset,
  kind: 'image' | 'video',
): Promise<readonly PriceLine[]> {
  const binding = primaryBinding(preset)

  const live = await loadLivePricing({
    provider: binding.provider,
    kind,
    modelId: binding.modelId,
    fallback: binding.pricing.fallback,
    presetId: preset.id,
  })

  if (!isNil(live.lines)) {
    return live.lines
  }

  if (kind === 'image') {
    return parseImagePricingSkus(live.skus).lines
  }

  return parseVideoPricingSkus(live.skus).lines
}

async function liveStampOf(
  preset: ImagePreset | VideoPreset,
  kind: 'image' | 'video',
): Promise<string> {
  const lines = await liveLinesOf(preset, kind)

  return required(testRateStampOf(lines), `${preset.id} live rate stamp`)
}

function videoRecord(params: {
  preset: VideoPreset
  input: GenerationInput
  actualUsd: number
  rateStamp?: string
}): GenerationRecord {
  const { preset, input, actualUsd, rateStamp } = params
  const base = storedRecord(randomUUID())

  return {
    ...base,
    createdAt: '2026-12-20T00:00:00.000Z',
    updatedAt: '2026-12-20T00:00:00.000Z',
    status: 'completed',
    preset: {
      id: preset.id,
      title: preset.title,
      slug: primaryBinding(preset).modelId,
    },
    input,
    inputsSnapshot: {},
    cost: {
      currency: 'USD',
      pricePerSec: actualUsd / Math.max(input.duration, 1),
      priceSource: 'live',
      estimatedUsd: actualUsd / 3,
      actualUsd,
      referenceSeconds: 0,
      pricingVersion: PRICING_VERSION,
      isByok: false,
      billed: true,
      ...(isNil(rateStamp) ? {} : { rateStamp }),
    },
  }
}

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

    const draft = videoDraft({
      preset,
      resolution: '720p',
      duration: 5,
      quality: null,
    })

    const rateStamp = await liveStampOf(preset, 'video')
    const baseline = await estimateGeneration(draft)
    const formulaUsd = required(baseline.estimatedUsd, 'formula usd')

    expect(baseline.isApproximate).toBe(true)

    await saveGeneration(
      videoRecord({
        preset,
        input: draft.input,
        actualUsd: formulaUsd * 3,
        rateStamp,
      }),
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

interface ImageFamilyCase {
  presetId: string
  resolution: string
  quality?: 'high' | 'low' | null
}

const IMAGE_EXACT_FAMILIES: readonly ImageFamilyCase[] = [
  { presetId: 'flux-3-1-image', resolution: '1K', quality: 'high' },
  { presetId: 'flux-3-image-klein', resolution: '1K' },
  { presetId: 'seedream-5-0-flash', resolution: '1K' },
  { presetId: 'seedream-5-0-lite', resolution: '2K' },
  { presetId: 'seedream-5-0-pro', resolution: '1K' },
  { presetId: 'seedream-5-5', resolution: '1K' },
  { presetId: 'muse-image-2', resolution: '1K' },
]

describe('exact-line image model families ignore live learned overrides', () => {
  it.each(IMAGE_EXACT_FAMILIES)('$presetId', async (row) => {
    const preset = imagePreset(row.presetId)

    const input = imageGenerationInput({
      presetId: preset.id,
      resolution: row.resolution,
      quality: row.quality ?? null,
    })

    const baseline = await priceImage({ preset, input, promptChars: PROMPT_CHARS })
    const formulaUsd = required(baseline.quote.usd, `${preset.id} formula usd`)

    expect(baseline.quote.isApproximate).toBe(false)
    expect(baseline.quote.isLearned).toBe(false)

    const rateStamp = await liveStampOf(preset, 'image')

    const record = imageRecord({
      id: randomUUID(),
      createdAt: '2026-12-20T00:00:00.000Z',
      updatedAt: '2026-12-20T00:00:00.000Z',
      status: 'completed',
      preset: {
        id: preset.id,
        title: preset.title,
        slug: primaryBinding(preset).modelId,
      },
      input,
      cost: {
        currency: 'USD',
        unit: 'image',
        estimatedUsd: formulaUsd,
        actualUsd: formulaUsd * 3,
        priceSource: 'live',
        billed: true,
        pricingVersion: PRICING_VERSION,
        rateStamp,
      },
    })

    await saveImage(record)

    const priced = await priceImage({ preset, input, promptChars: PROMPT_CHARS })

    expect(required(priced.quote.usd, `${preset.id} usd`)).toBeCloseTo(formulaUsd)
    expect(priced.quote.isLearned).toBe(false)
    expect(priced.quote.isApproximate).toBe(false)
  })
})

interface VideoFamilyCase {
  presetId: string
  resolution: string
  quality?: 'high' | 'low' | null
  audio?: boolean
}

const VIDEO_EXACT_FAMILIES: readonly VideoFamilyCase[] = [
  { presetId: 'flux-3-1-video', resolution: '720p', quality: 'high' },
  { presetId: 'wan-3.0', resolution: '720p', quality: null },
  { presetId: 'wan-3.0-prime', resolution: '720p', quality: null },
  { presetId: 'happywan', resolution: '720p', quality: null },
  { presetId: 'minimax-h3', resolution: '2K', quality: null },
  { presetId: 'minimax-h3-max', resolution: '480p', quality: null },
  { presetId: 'muse-video-2', resolution: '720p', quality: null },
  { presetId: 'gemini-omni-1.2-flash', resolution: '720p', quality: null, audio: true },
]

describe('exact-line video model families ignore live learned overrides', () => {
  it.each(VIDEO_EXACT_FAMILIES)('$presetId', async (row) => {
    const preset = getPreset(row.presetId)

    const draft = videoDraft({
      preset,
      resolution: row.resolution,
      duration: 5,
      quality: row.quality ?? null,
      ...(isNil(row.audio) ? {} : { audio: row.audio }),
    })

    const baseline = await estimateGeneration(draft)
    const formulaUsd = required(baseline.estimatedUsd, `${preset.id} formula usd`)

    expect(baseline.isApproximate).toBe(false)
    expect(baseline.isLearned).toBe(false)

    const rateStamp = await liveStampOf(preset, 'video')

    await saveGeneration(
      videoRecord({
        preset,
        input: draft.input,
        actualUsd: formulaUsd * 3,
        rateStamp,
      }),
    )

    const priced = await estimateGeneration(draft)

    expect(required(priced.estimatedUsd, `${preset.id} usd`)).toBeCloseTo(formulaUsd)
    expect(priced.isLearned).toBe(false)
    expect(priced.isApproximate).toBe(false)
  })
})

describe('rate stamp validation in calibration lookups', () => {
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

  it('requires a matching stamp for exact-line video records and keeps legacy token records', () => {
    const references: MediaKindCounts = { image: 0, video: 0, audio: 0 }
    const exactPreset = getPreset('wan-3.0')

    const exactDraft = videoDraft({
      preset: exactPreset,
      resolution: '720p',
      duration: 5,
      quality: null,
    })

    const exactBase = {
      preset: exactPreset,
      input: exactDraft.input,
      references,
      frameImages: 0,
      referenceSeconds: 0,
    }

    const stampedExact = videoRecord({
      preset: exactPreset,
      input: exactDraft.input,
      actualUsd: 0.5,
      rateStamp: 'rates-a',
    })

    const unstampedExact = videoRecord({
      preset: exactPreset,
      input: exactDraft.input,
      actualUsd: 0.5,
    })

    expect(
      lastVideoCalibrationActual({
        ...exactBase,
        records: [stampedExact],
        rateStamp: 'rates-a',
      }),
    ).toBeCloseTo(0.5)

    expect(
      lastVideoCalibrationActual({
        ...exactBase,
        records: [stampedExact],
        rateStamp: 'rates-b',
      }),
    ).toBeNull()

    expect(
      lastVideoCalibrationActual({
        ...exactBase,
        records: [unstampedExact],
        rateStamp: 'rates-a',
      }),
    ).toBeNull()

    const tokenPreset = getPreset('seedance-2.5')

    const tokenDraft = videoDraft({
      preset: tokenPreset,
      resolution: '720p',
      duration: 5,
      quality: null,
    })

    const tokenBase = {
      preset: tokenPreset,
      input: tokenDraft.input,
      references,
      frameImages: 0,
      referenceSeconds: 0,
    }

    const unstampedToken = videoRecord({
      preset: tokenPreset,
      input: tokenDraft.input,
      actualUsd: 0.5,
    })

    const stampedToken = videoRecord({
      preset: tokenPreset,
      input: tokenDraft.input,
      actualUsd: 0.5,
      rateStamp: 'rates-a',
    })

    expect(
      lastVideoCalibrationActual({
        ...tokenBase,
        records: [unstampedToken],
        rateStamp: null,
      }),
    ).toBeCloseTo(0.5)

    expect(
      lastVideoCalibrationActual({
        ...tokenBase,
        records: [stampedToken],
        rateStamp: 'rates-a',
      }),
    ).toBeCloseTo(0.5)

    expect(
      lastVideoCalibrationActual({
        ...tokenBase,
        records: [stampedToken],
        rateStamp: 'rates-b',
      }),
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
