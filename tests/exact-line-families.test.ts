import { randomUUID } from 'node:crypto'

import { isNil } from 'lodash-es'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { PRICING_VERSION } from '@/core/constants'
import { getPreset } from '@/core/presets'
import { primaryBinding } from '@/core/presets/common/bindings'
import { registerOpenRouterPricing } from '@/server/providers/openrouter/pricing'
import { saveGeneration } from '@/server/repos/generations'
import { saveImage } from '@/server/repos/images'
import { estimateGeneration } from '@/server/services/estimate-generation'
import { priceImage } from '@/server/services/image-price'

import { clearPricingRecords, liveStampOf, videoRecord } from './helpers/exact-line-fixture'
import { imagePreset } from './helpers/image-presets'
import { imageRecord } from './helpers/image-record'
import { imageGenerationInput, PROMPT_CHARS, videoDraft } from './helpers/pricing-audit'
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
