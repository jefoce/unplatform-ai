import { describe, expect, it } from 'vitest'

import type { Dict } from '@/core/utility-types'
import { buildRequestBody } from '@/server/providers/openrouter/body'
import type { ResolvedMedia } from '@/server/providers/types'

import { getPreset } from '../src/core/presets'
import { primaryBinding } from '../src/core/presets/common/bindings'
import { parseVideoPricingSkus } from '../src/core/pricing/lines'
import { quote, quoteWithFallback } from '../src/core/pricing/quote'
import { videoQuoteContext } from '../src/core/pricing/video-context'
import { pricePerSec } from '../src/core/pricing/video-rate'
import type { GenerationInput } from '../src/core/schemas/generation-record'
import { loadCatalogSnapshot } from './helpers/catalog-snapshot'
import { required } from './helpers/required'

const MODEL_ID = 'meta/muse-video-2'

const LIVE_SKUS = {
  video_input_seconds: '0.08',
  video_output_seconds_720p: '0.08',
}

const MEDIA: Dict<ResolvedMedia> = {
  img: { id: 'img', kind: 'image', url: 'data:image/png;base64,IMG' },
  vid: { id: 'vid', kind: 'video', url: 'data:video/mp4;base64,VID' },
  aud: { id: 'aud', kind: 'audio', url: 'data:audio/mpeg;base64,AUD' },
}

const muse = getPreset('muse-video-2')
const binding = primaryBinding(muse)

interface MuseContextParams {
  duration?: number
  referenceSeconds?: number
  references?: { image: number; video: number; audio: number }
}

function museContext(params: MuseContextParams = {}) {
  return videoQuoteContext({
    preset: muse,
    input: {
      resolution: '720p',
      aspect: '16:9',
      quality: null,
      audio: true,
      duration: params.duration ?? 5,
      promptChars: 0,
      references: params.references ?? { image: 0, video: 0, audio: 0 },
      frameImages: 0,
      referenceSeconds: params.referenceSeconds ?? 0,
    },
  })
}

const MUSE_CASES = [
  { name: 'plain 5s', ctx: museContext(), expected: 0.4 },
  {
    name: '20 image refs',
    ctx: museContext({ references: { image: 20, video: 0, audio: 0 } }),
    expected: 0.4,
  },
  {
    name: '1 audio ref',
    ctx: museContext({ references: { image: 0, video: 0, audio: 1 } }),
    expected: 0.4,
  },
  {
    name: '1 video ref with 5s',
    ctx: museContext({ referenceSeconds: 5, references: { image: 0, video: 1, audio: 0 } }),
    expected: 0.8,
  },
  {
    name: 'all refs with 5s video',
    ctx: museContext({ referenceSeconds: 5, references: { image: 20, video: 1, audio: 1 } }),
    expected: 0.8,
  },
  { name: '4s min', ctx: museContext({ duration: 4 }), expected: 0.32 },
  { name: '30s max', ctx: museContext({ duration: 30 }), expected: 2.4 },
]

describe('Muse Video 2 preset', () => {
  it('keeps the live snapshot facts', () => {
    const snapshot = loadCatalogSnapshot()
    const model = required(snapshot.videoById.get(MODEL_ID), 'Muse Video 2 snapshot model')

    expect(muse.id).toBe('muse-video-2')
    expect(muse.family).toBe('meta')
    expect(muse.title).toBe('Muse Video 2')
    expect(muse.icon).toBe('sparkles')
    expect(muse.resolutions).toEqual(['720p'])
    expect(muse.defaultResolution).toBe('720p')
    expect(muse.aspectRatios).toEqual(['16:9', '9:16', '1:1', '4:3', '3:4', '21:9'])
    expect(muse.defaultAspectRatio).toBe('16:9')
    expect(muse.duration).toMatchObject({ min: 4, max: 30, default: 5 })
    expect(muse.duration.options).toEqual(expect.arrayContaining([4, 30]))
    expect(muse.frames).toEqual({ start: false, end: false })
    expect(muse.seed).toBe(false)
    expect(muse.audio).toEqual({ supported: true, default: true, canDisable: false })
    expect(muse.references).toMatchObject({ image: 20, video: 1, audio: 1 })
    expect(muse.refLabel).toBe('{Kind} {n}')
    expect(muse.outputSizes?.['720p']?.['16:9']).toBe('1280x720')
    expect(model.supported_durations).toEqual(expect.arrayContaining([4, 30]))
    expect(model.supported_resolutions).toEqual(['720p'])

    expect(model.output_modalities?.[0]?.supported_parameters?.task?.values).toEqual([
      'generate',
      'edit',
      'extend',
    ])

    expect(binding.provider).toBe('openrouter')
    expect(binding.modelId).toBe(MODEL_ID)
    expect(binding.pricing.billing?.kind).toBe('perSecond')

    expect(binding.pricing.fallback).toEqual({
      video_input_seconds: 0.08,
      video_output_seconds_720p: 0.08,
    })
  })
})

describe('Muse Video 2 pricing', () => {
  it('prices 5 seconds of 720p output from live lines at 0.40', () => {
    const lines = parseVideoPricingSkus(LIVE_SKUS).lines
    const result = quoteWithFallback({ preset: muse, binding, ctx: museContext(), lines })

    expect(result?.total).toBeCloseTo(0.4, 8)
    expect(result?.isApproximate).toBe(false)
    expect(result?.source).toBe('live')
    expect(pricePerSec({ preset: muse, ctx: museContext() })).toBeCloseTo(0.08, 8)
    expect(pricePerSec({ preset: muse, ctx: museContext(), lines })).toBeCloseTo(0.08, 8)
  })

  it('charges bare input video seconds on top of output seconds', () => {
    const lines = parseVideoPricingSkus(LIVE_SKUS).lines
    const ctx = museContext({ referenceSeconds: 5, references: { image: 0, video: 1, audio: 0 } })
    const result = quote({ preset: muse, binding, ctx, lines })

    expect(result?.total).toBeCloseTo(0.8, 8)
    expect(result?.isApproximate).toBe(false)
    expect(result?.source).toBe('live')
    expect(quote({ preset: muse, binding, ctx })?.total).toBeCloseTo(0.8, 8)
  })

  it.each(MUSE_CASES)('prices $name from live lines and keeps fallback within 10%', (entry) => {
    const lines = parseVideoPricingSkus(LIVE_SKUS).lines
    const live = quote({ preset: muse, binding, ctx: entry.ctx, lines })
    const fallback = quote({ preset: muse, binding, ctx: entry.ctx })

    expect(live?.total, entry.name).toBeCloseTo(entry.expected, 8)
    expect(live?.source, entry.name).toBe('live')
    expect(live?.isApproximate, entry.name).toBe(false)
    expect(fallback?.total, entry.name).toBeCloseTo(entry.expected, 8)

    const liveTotal = required(live?.total ?? null, `${entry.name} live total`)
    const fallbackTotal = required(fallback?.total ?? null, `${entry.name} fallback total`)

    expect(Math.abs(fallbackTotal - liveTotal) / liveTotal, entry.name).toBeLessThanOrEqual(0.1)
  })
})

describe('Muse Video 2 request body', () => {
  it('sends references but no generate_audio, seed or frames', () => {
    const input: GenerationInput = {
      presetId: muse.id,
      tab: 'references',
      prompt: 'A cat',
      audio: true,
      duration: 5,
      aspectRatio: '16:9',
      resolution: '720p',
      quality: null,
      frames: { start: null, end: null },
      references: ['img', 'vid', 'aud'],
      seed: 42,
    }

    const body = buildRequestBody({ input, preset: muse, media: MEDIA })

    expect(body.model).toBe(MODEL_ID)
    expect(body.duration).toBe(5)
    expect(body.resolution).toBe('720p')
    expect(body.aspect_ratio).toBe('16:9')
    expect(body.generate_audio).toBeUndefined()
    expect(body.seed).toBeUndefined()
    expect(body.frame_images).toBeUndefined()
    expect(Object.hasOwn(body, 'task')).toBe(false)
    expect(body.input_references).toHaveLength(3)

    expect(
      body.input_references?.map((part) => {
        return part.type
      }),
    ).toEqual(['image_url', 'video_url', 'audio_url'])
  })
})
