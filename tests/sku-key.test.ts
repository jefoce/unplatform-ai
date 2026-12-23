import { describe, expect, it } from 'vitest'

import { VIDEO_PRESETS } from '../src/core/presets'
import { primaryBinding } from '../src/core/presets/common/bindings'
import { IMAGE_PRESETS } from '../src/core/presets/image'
import type { ImagePreset } from '../src/core/presets/image/types'
import { quoteImageLines } from '../src/core/pricing/image-calculator'
import { parseImagePricingSkus, parseVideoPricingSkus } from '../src/core/pricing/lines'
import { imageQuoteContext, quote } from '../src/core/pricing/quote'
import { skuKey } from '../src/core/pricing/sku'
import type { LegacyPricingConfig } from '../src/core/pricing/types'
import { quoteVideoLinesInternal } from '../src/core/pricing/video-calculator'
import { testVideoContext } from './helpers/video-context'

function imageContext(preset: ImagePreset) {
  return imageQuoteContext(preset, {
    count: 1,
    aspectRatio: preset.defaultAspectRatio,
    resolution: preset.defaultResolution,
    quality: preset.defaultQuality,
    background: preset.defaultBackground,
    references: [],
    promptChars: 0,
  })
}

describe('shipped video billing models', () => {
  it('declares one billing model and no legacy key templates for every preset', () => {
    for (const preset of VIDEO_PRESETS) {
      const pricing = primaryBinding(preset).pricing

      expect(pricing.billing, preset.id).toBeDefined()
      expect(pricing.formula, preset.id).toBeUndefined()
      expect(pricing.skuRules, preset.id).toBeUndefined()
    }
  })

  it('prices every fallback from parsed lines', () => {
    for (const preset of VIDEO_PRESETS) {
      const binding = primaryBinding(preset)
      const parsed = parseVideoPricingSkus(binding.pricing.fallback)

      expect(parsed.unknownKeys, preset.id).toEqual([])
      expect(parsed.lines.length, preset.id).toBeGreaterThan(0)

      const result = quoteVideoLinesInternal({
        preset,
        binding,
        ctx: testVideoContext({ preset }),
        lines: parsed.lines,
        source: 'fallback',
      })

      expect(result.quote?.total, preset.id).toBeGreaterThan(0)
    }
  })

  it('quotes every preset from its fallback lines', () => {
    for (const preset of VIDEO_PRESETS) {
      const result = quote({
        preset,
        binding: primaryBinding(preset),
        ctx: testVideoContext({ preset }),
      })

      expect(result?.total, preset.id).toBeGreaterThan(0)
      expect(result?.source, preset.id).toBe('fallback')
    }
  })
})

describe('shipped image billing models', () => {
  it('declares one billing model and no legacy key templates for every preset', () => {
    for (const preset of IMAGE_PRESETS) {
      const pricing = primaryBinding(preset).pricing

      expect(pricing.billing, preset.id).toBeDefined()
      expect(pricing.formula, preset.id).toBeUndefined()
      expect(pricing.skuRules, preset.id).toBeUndefined()
    }
  })

  it('prices every fallback from parsed lines', () => {
    for (const preset of IMAGE_PRESETS) {
      const binding = primaryBinding(preset)
      const parsed = parseImagePricingSkus(binding.pricing.fallback)

      expect(parsed.unknownKeys, preset.id).toEqual([])
      expect(parsed.lines.length, preset.id).toBeGreaterThan(0)

      const result = quoteImageLines({
        preset,
        binding,
        ctx: imageContext(preset),
        lines: parsed.lines,
        source: 'fallback',
      })

      expect(result.quote?.total, preset.id).toBeGreaterThan(0)
    }
  })

  it('quotes every preset from its fallback lines', () => {
    for (const preset of IMAGE_PRESETS) {
      const result = quote({
        preset,
        binding: primaryBinding(preset),
        ctx: imageContext(preset),
      })

      expect(result?.total, preset.id).toBeGreaterThan(0)
      expect(result?.source, preset.id).toBe('fallback')
    }
  })
})

describe('legacy SKU helper for custom pricing', () => {
  it('resolves a custom per-second rule key', () => {
    const pricing: LegacyPricingConfig = {
      formula: 'perSecond',
      skuRules: [
        { when: { audio: true }, key: 'with_audio' },
        { when: {}, key: 'without_audio' },
      ],
      fallback: { with_audio: 0.3, without_audio: 0.2 },
    }

    expect(skuKey(pricing, { resolution: '1080p', audio: true, hasVideoInput: false })).toBe(
      'with_audio',
    )

    expect(skuKey(pricing, { resolution: '1080p', audio: false, hasVideoInput: false })).toBe(
      'without_audio',
    )
  })
})
