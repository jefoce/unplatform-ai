import { describe, expect, it } from 'vitest'

import { buildRequestBody } from '@/server/providers/openrouter/body'

import { getPreset } from '../src/core/presets'
import { primaryBinding } from '../src/core/presets/common/bindings'
import type { Resolution } from '../src/core/presets/video/types'
import { parseVideoPricingSkus } from '../src/core/pricing/lines'
import { quoteWithFallback } from '../src/core/pricing/quote'
import { type VideoQuoteContext, videoQuoteContext } from '../src/core/pricing/video-context'
import { pricePerSec } from '../src/core/pricing/video-rate'
import type { GenerationInput } from '../src/core/schemas/generation-record'
import { testVideoTotal } from './helpers/video-context'

const maxim = getPreset('minimax-h3-max')

const LIVE_MAX_SKUS = {
  duration_seconds: '0.08',
  duration_seconds_480p: '0.05',
  duration_seconds_768p: '0.08',
}

function maxCtx(resolution: Resolution): VideoQuoteContext {
  return videoQuoteContext({
    preset: maxim,
    input: {
      resolution,
      aspect: '16:9',
      quality: null,
      audio: false,
      duration: 5,
      promptChars: 0,
      references: { image: 0, video: 0, audio: 0 },
      frameImages: 0,
      referenceSeconds: 0,
    },
  })
}

describe('MiniMax H3 Max preset', () => {
  it('keeps the live snapshot facts', () => {
    expect(maxim.id).toBe('minimax-h3-max')
    expect(maxim.family).toBe('minimax')
    expect(maxim.title).toBe('MiniMax H3 Max')
    expect(maxim.icon).toBe('audio-lines')
    expect(maxim.resolutions).toEqual(['480p', '768p'])
    expect(maxim.defaultResolution).toBe('768p')
    expect(maxim.aspectRatios).toEqual(['21:9', '16:9', '4:3', '1:1', '3:4', '9:16'])
    expect(maxim.defaultAspectRatio).toBe('16:9')
    expect(maxim.duration).toMatchObject({ min: 5, max: 15, default: 5 })
    expect(maxim.duration.options).toEqual(expect.arrayContaining([5, 15]))
    expect(maxim.frames).toEqual({ start: true, end: true })
    expect(maxim.seed).toBe(false)
    expect(maxim.audio).toEqual({ supported: false, default: false, canDisable: false })
    expect(maxim.references).toMatchObject({ image: 10, video: 0, audio: 0 })
    expect(maxim.outputSizes?.['480p']?.['16:9']).toBe('854x480')
    expect(maxim.outputSizes?.['768p']?.['16:9']).toBe('1366x768')

    const binding = primaryBinding(maxim)

    expect(binding.modelId).toBe('minimax/hailuo-3-max')
    expect(binding.pricing.billing?.kind).toBe('perSecond')

    expect(binding.pricing.fallback).toEqual({
      duration_seconds: 0.08,
      duration_seconds_480p: 0.05,
      duration_seconds_768p: 0.08,
    })
  })
})

describe('pricePerSec MiniMax H3 Max', () => {
  it('charges the snapshot resolution rates', () => {
    expect(pricePerSec({ preset: maxim, ctx: maxCtx('480p') })).toBeCloseTo(0.05, 8)
    expect(pricePerSec({ preset: maxim, ctx: maxCtx('768p') })).toBeCloseTo(0.08, 8)
  })

  it('prices 5 seconds from live lines without marking them approximate', () => {
    const lines = parseVideoPricingSkus(LIVE_MAX_SKUS).lines
    const binding = primaryBinding(maxim)

    for (const row of [
      { resolution: '480p', expected: 0.25 },
      { resolution: '768p', expected: 0.4 },
    ] as const) {
      const quote = quoteWithFallback({
        preset: maxim,
        binding,
        ctx: maxCtx(row.resolution),
        lines,
      })

      expect(quote?.total).toBeCloseTo(row.expected, 8)
      expect(quote?.isApproximate).toBe(false)
      expect(quote?.source).toBe('live')
    }
  })

  it('keeps fallback rates within 10% of live lines', () => {
    const lines = parseVideoPricingSkus(LIVE_MAX_SKUS).lines

    for (const resolution of ['480p', '768p'] as const) {
      const context = maxCtx(resolution)
      const live = pricePerSec({ preset: maxim, ctx: context, lines })
      const fallback = pricePerSec({ preset: maxim, ctx: context })

      expect(live).not.toBeNull()
      expect(fallback).not.toBeNull()

      if (live === null || fallback === null) {
        throw new Error(`Missing MiniMax H3 Max rate at ${resolution}`)
      }

      expect(Math.abs(fallback - live) / live).toBeLessThanOrEqual(0.1)
    }
  })

  it.each([
    { resolution: '480p', expected: 0.25 },
    { resolution: '768p', expected: 0.4 },
  ])('prices the fallback matrix at $resolution for 5 s', (row) => {
    expect(testVideoTotal({ preset: maxim, resolution: row.resolution, duration: 5 })).toBeCloseTo(
      row.expected,
      8,
    )
  })
})

describe('MiniMax H3 Max request body', () => {
  it('omits generate_audio and seed', () => {
    const input: GenerationInput = {
      presetId: maxim.id,
      tab: 'frames',
      prompt: 'A cat',
      audio: true,
      duration: 5,
      aspectRatio: '16:9',
      resolution: '768p',
      quality: null,
      frames: { start: null, end: null },
      references: [],
      seed: 42,
    }

    const body = buildRequestBody({ input, preset: maxim, media: {} })

    expect(body.model).toBe('minimax/hailuo-3-max')
    expect(body.generate_audio).toBeUndefined()
    expect(body.seed).toBeUndefined()
  })
})
