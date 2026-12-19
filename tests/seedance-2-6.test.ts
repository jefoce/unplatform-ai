/* eslint-disable max-lines -- snapshot facts and pricing cases stay in one suite */

import { describe, expect, it } from 'vitest'

import { getPreset } from '../src/core/presets'
import { primaryBinding } from '../src/core/presets/common/bindings'
import { parseVideoPricingSkus } from '../src/core/pricing/lines'
import { quote, quoteWithFallback } from '../src/core/pricing/quote'
import { videoQuoteContext } from '../src/core/pricing/video-context'
import { pricePerSec } from '../src/core/pricing/video-rate'
import type { Dict } from '../src/core/utility-types'
import { buildRequestBody } from '../src/server/providers/openrouter/body'
import type { ResolvedMedia } from '../src/server/providers/types'
import { loadCatalogSnapshot } from './helpers/catalog-snapshot'
import { required } from './helpers/required'

const MODEL_ID = 'bytedance/seedance-2.6'

const RESOLUTIONS = ['720p', '1080p', '4K']
const ASPECTS = ['16:9', '4:3', '1:1', '3:4', '9:16', '21:9']

const SIZES = [
  '1280x720',
  '1112x834',
  '960x960',
  '834x1112',
  '720x1280',
  '1470x630',
  '1920x1080',
  '1440x1080',
  '1080x1080',
  '1080x1440',
  '1080x1920',
  '2520x1080',
  '3840x2160',
  '2880x2160',
  '2160x2160',
  '2160x2880',
  '2160x3840',
  '5040x2160',
]

const LIVE_SKUS = {
  video_tokens: '0.0000117',
  video_tokens_1080p: '0.0000128',
  video_tokens_1080p_with_video_input: '0.0000077',
  video_tokens_4k: '0.0000052',
  video_tokens_4k_with_video_input: '0.0000032',
  video_tokens_with_video_input: '0.000007',
  video_tokens_without_audio: '0.0000117',
}

const LIVE_LINES = parseVideoPricingSkus(LIVE_SKUS).lines

const MEDIA: Dict<ResolvedMedia> = {
  img: { id: 'img', kind: 'image', url: 'data:image/png;base64,IMG' },
  vid: { id: 'vid', kind: 'video', url: 'data:video/mp4;base64,VID' },
  aud: { id: 'aud', kind: 'audio', url: 'data:audio/mpeg;base64,AUD' },
}

const seedance = getPreset('seedance-2.6')
const binding = primaryBinding(seedance)

interface SeedanceContextParams {
  resolution?: string
  aspect?: string
  duration?: number
  audio?: boolean
  hasVideoInput?: boolean
}

function seedanceContext(params: SeedanceContextParams = {}) {
  return videoQuoteContext({
    preset: seedance,
    input: {
      resolution: params.resolution ?? '720p',
      aspect: params.aspect ?? '16:9',
      quality: null,
      audio: params.audio ?? true,
      duration: params.duration ?? 5,
      promptChars: 0,
      references: {
        image: 0,
        video: params.hasVideoInput === true ? 1 : 0,
        audio: 0,
      },
      frameImages: 0,
      referenceSeconds: 0,
    },
  })
}

function livePricePerSec(params: SeedanceContextParams = {}): number | null {
  return pricePerSec({ preset: seedance, ctx: seedanceContext(params), lines: LIVE_LINES })
}

function seedanceLiveTotal(params: SeedanceContextParams = {}): number | null {
  return (
    quote({ preset: seedance, binding, ctx: seedanceContext(params), lines: LIVE_LINES })?.total ??
    null
  )
}

function flatSizes(): (string | undefined)[] {
  const sizes: (string | undefined)[] = []

  for (const resolution of RESOLUTIONS) {
    for (const aspect of ASPECTS) {
      sizes.push(seedance.outputSizes?.[resolution]?.[aspect])
    }
  }

  return sizes
}

function checkSnapshotFacts(): void {
  const snapshot = loadCatalogSnapshot()
  const model = required(snapshot.videoById.get(MODEL_ID), 'Seedance 2.6 snapshot model')

  expect(seedance.id).toBe('seedance-2.6')
  expect(seedance.family).toBe('seedance')
  expect(seedance.title).toBe('Seedance 2.6')
  expect(seedance.icon).toBe('audio-lines')
  expect(seedance.resolutions).toEqual(RESOLUTIONS)
  expect(seedance.defaultResolution).toBe('720p')
  expect(seedance.aspectRatios).toEqual(ASPECTS)
  expect(seedance.defaultAspectRatio).toBe('16:9')

  expect(seedance.duration).toEqual({
    min: 4,
    max: 30,
    default: 5,
    options: [4, 5, 8, 10, 15, 20, 30],
  })

  expect(seedance.frames).toEqual({ start: true, end: true })
  expect(seedance.seed).toBe(true)
  expect(seedance.qualities).toBeNull()
  expect(seedance.defaultQuality).toBeNull()
  expect(seedance.audio).toEqual({ supported: true, default: true, canDisable: true })

  expect(seedance.references).toEqual({
    image: 30,
    video: 10,
    audio: 10,
    videoTotalSec: 30,
    audioTotalSec: 30,
    videoMinSec: 2,
    audioMinSec: 2,
    audioNeedsVisual: true,
  })

  expect(seedance.refLabel).toBe('@{Kind} {n}')
  expect(seedance.promptMaxChars).toBe(5000)
  expect(seedance.maxInputPlusOutputSec).toBeNull()
  expect(seedance.deprecated).toBeUndefined()
  expect(seedance.replacedBy).toBeUndefined()

  expect(model.supported_resolutions).toEqual(RESOLUTIONS)
  expect(model.supported_aspect_ratios).toEqual(ASPECTS)
  expect(model.supported_durations).toEqual(expect.arrayContaining([4, 5, 6, 7, 8, 9, 10, 29, 30]))

  expect(model.supported_qualities).toBeNull()
  expect(model.supported_frame_images).toEqual(['first_frame', 'last_frame'])
  expect(model.generate_audio).toBe(true)
  expect(model.seed).toBe(true)
  expect(model.pricing_skus).toEqual(LIVE_SKUS)
  expect(flatSizes()).toEqual(SIZES)
  expect(model.supported_sizes).toEqual(SIZES)
}

function checkBilling(): void {
  expect(binding.provider).toBe('openrouter')
  expect(binding.modelId).toBe(MODEL_ID)
  expect(binding.transport).toEqual({ image: 'base64', video: 'url', audio: 'auto' })
  expect(binding.pricing.fps).toBe(24)
  expect(binding.pricing.minBillableSec).toBe(0)
  expect(binding.pricing.referenceVideoFactor).toBe(1)

  expect(binding.pricing.billing).toMatchObject({
    kind: 'videoTokens',
    outputBillable: 'output',
    outputUnit: 'token',
    criteria: {
      usesResolution: true,
      usesQuality: false,
      usesAudio: true,
      usesVideoInput: true,
    },
  })

  expect(binding.pricing.fallback).toEqual({
    video_tokens: 0.0000117,
    video_tokens_1080p: 0.0000128,
    video_tokens_1080p_with_video_input: 0.0000077,
    video_tokens_4k: 0.0000052,
    video_tokens_4k_with_video_input: 0.0000032,
    video_tokens_with_video_input: 0.000007,
    video_tokens_without_audio: 0.0000117,
  })

  expect(seedance.referenceLimits?.image?.formats).toEqual([
    'jpg',
    'jpeg',
    'png',
    'webp',
    'bmp',
    'tif',
    'tiff',
    'gif',
    'heic',
    'heif',
  ])

  expect(seedance.referenceLimits?.video).toEqual({})
  expect(seedance.referenceLimits?.audio).toEqual({})
}

const LINE_CASES = [
  { name: '720p base', params: {}, perSec: 0.25272, total: 1.2636 },
  { name: '720p without audio', params: { audio: false }, perSec: 0.25272, total: 1.2636 },
  {
    name: '720p with video input',
    params: { hasVideoInput: true },
    perSec: 0.1512,
    total: 0.756,
  },
  {
    name: '1080p base',
    params: { resolution: '1080p' },
    perSec: 0.62208,
    total: 3.1104,
  },
  {
    name: '1080p with video input',
    params: { resolution: '1080p', hasVideoInput: true },
    perSec: 0.37422,
    total: 1.8711,
  },
  { name: '4K base', params: { resolution: '4K' }, perSec: 1.01088, total: 5.0544 },
  {
    name: '4K with video input',
    params: { resolution: '4K', hasVideoInput: true },
    perSec: 0.62208,
    total: 3.1104,
  },
]

const PRICE_ROWS = [
  { resolution: '720p', usd: 1.2636 },
  { resolution: '1080p', usd: 3.1104 },
  { resolution: '4K', usd: 5.0544 },
]

describe('Seedance 2.6 preset', () => {
  it('keeps the live snapshot facts', () => {
    checkSnapshotFacts()
  })

  it('uses the Seedance billing model and snapshot fallback rates', () => {
    checkBilling()
  })

  it('parses every snapshot pricing line without unknown keys', () => {
    const parsed = parseVideoPricingSkus(LIVE_SKUS)

    expect(parsed.unknownKeys).toEqual([])
    expect(parsed.lines).toHaveLength(7)
  })
})

describe('Seedance 2.6 line rates', () => {
  it.each(PRICE_ROWS)('prices 5 seconds of $resolution output at $usd', ({ resolution, usd }) => {
    const ctx = seedanceContext({ resolution })
    const result = quoteWithFallback({ preset: seedance, binding, ctx, lines: LIVE_LINES })

    expect(result?.total).toBeCloseTo(usd, 8)
    expect(result?.source).toBe('live')
    expect(result?.isApproximate).toBe(true)
    expect(pricePerSec({ preset: seedance, ctx, lines: LIVE_LINES })).toBeCloseTo(usd / 5, 8)
  })

  it.each(LINE_CASES)(
    'selects the $name line and keeps fallback within 10 percent',
    ({ name, params, perSec, total }) => {
      const ctx = seedanceContext(params)
      const live = quote({ preset: seedance, binding, ctx, lines: LIVE_LINES })
      const fallback = quote({ preset: seedance, binding, ctx })

      expect(pricePerSec({ preset: seedance, ctx, lines: LIVE_LINES }), name).toBeCloseTo(perSec, 8)
      expect(live?.total, name).toBeCloseTo(total, 8)
      expect(live?.source, name).toBe('live')
      expect(live?.isApproximate, name).toBe(true)
      expect(fallback?.total, name).toBeCloseTo(total, 8)

      const liveTotal = required(live?.total ?? null, `${name} live total`)
      const fallbackTotal = required(fallback?.total ?? null, `${name} fallback total`)

      expect(Math.abs(fallbackTotal - liveTotal) / liveTotal, name).toBeLessThanOrEqual(0.1)
    },
  )
})

describe('Seedance 2.6 pricing', () => {
  it('uses resolution over the no-audio line at 1080p and 4K', () => {
    expect(livePricePerSec({ resolution: '1080p', audio: false })).toBeCloseTo(0.62208, 8)
    expect(livePricePerSec({ resolution: '4K', audio: false })).toBeCloseTo(1.01088, 8)
  })

  it('selects the without_audio line when audio is off', () => {
    const lines = parseVideoPricingSkus({ video_tokens_without_audio: '0.00002' }).lines
    const ctx = seedanceContext({ audio: false })

    expect(pricePerSec({ preset: seedance, ctx, lines })).toBeCloseTo(21600 * 0.00002, 8)
  })

  it('prices 4 to 30 seconds and keeps zero reference seconds free', () => {
    expect(seedanceLiveTotal({ duration: 4 })).toBeCloseTo(1.01088, 8)
    expect(seedanceLiveTotal({ duration: 30 })).toBeCloseTo(7.5816, 8)
  })
})

describe('Seedance 2.6 request body', () => {
  it('sends audio, seed, frames and input references when supported', () => {
    const body = buildRequestBody({
      input: {
        presetId: seedance.id,
        tab: 'references',
        prompt: 'A cat',
        audio: false,
        duration: 5,
        aspectRatio: '16:9',
        resolution: '4K',
        quality: null,
        frames: { start: null, end: null },
        references: ['img', 'vid', 'aud'],
        seed: 42,
      },
      preset: seedance,
      media: MEDIA,
    })

    expect(body.model).toBe(MODEL_ID)
    expect(body.duration).toBe(5)
    expect(body.resolution).toBe('4K')
    expect(body.aspect_ratio).toBe('16:9')
    expect(body.generate_audio).toBe(false)
    expect(body.seed).toBe(42)
    expect(body.input_references).toHaveLength(3)

    expect(
      body.input_references?.map((part) => {
        return part.type
      }),
    ).toEqual(['image_url', 'video_url', 'audio_url'])
  })
})
