import { describe, expect, it } from 'vitest'

import { getPreset } from '../src/core/presets'
import { primaryBinding } from '../src/core/presets/common/bindings'
import type { VideoPreset } from '../src/core/presets/video/types'
import { quote } from '../src/core/pricing/quote'
import type { PricingConfig } from '../src/core/pricing/types'
import { type VideoQuoteContext, videoQuoteContext } from '../src/core/pricing/video-context'
import { showPrice } from '../src/core/pricing/visibility'

const BASE = getPreset('wan-3.0')

const CTX: VideoQuoteContext = videoQuoteContext({
  preset: BASE,
  input: {
    resolution: '720p',
    aspect: '16:9',
    quality: null,
    audio: true,
    duration: 5,
    promptChars: 0,
    references: { image: 0, video: 0, audio: 0 },
    frameImages: 0,
    referenceSeconds: 0,
  },
})

function withPricing(pricing: PricingConfig): VideoPreset {
  return { ...BASE, bindings: [{ ...primaryBinding(BASE), pricing }] }
}

describe('custom per-run video price', () => {
  it('quotes a zero price and hides it for a local model', () => {
    const preset = withPricing({ formula: 'perRun', skuRules: [], fallback: { per_run: 0 } })
    const result = quote({ preset, binding: preset.bindings[0], ctx: CTX })

    expect(result?.total).toBe(0)
    expect(showPrice({ local: true }, result?.total ?? 0)).toBe(false)
  })

  it('returns null when the per-run table has no price', () => {
    const preset = withPricing({ formula: 'perRun', skuRules: [], fallback: {} })
    const result = quote({ preset, binding: preset.bindings[0], ctx: CTX })

    expect(result).toBeNull()
  })
})
