import { describe, expect, it } from 'vitest'

import type { ImagePreset } from '../src/core/presets/image/types'
import { imageQuoteContext, quote } from '../src/core/pricing/quote'
import type { PricingConfig } from '../src/core/pricing/types'
import { showPrice } from '../src/core/pricing/visibility'
import { imagePreset } from './helpers/image-presets'

const BASE = imagePreset('flux-3-image-klein')

const CTX_INPUT = {
  count: 1,
  aspectRatio: '1:1' as const,
  resolution: null,
  quality: null,
  background: null,
  references: [],
  promptChars: 0,
}

function withPricing(pricing: PricingConfig): ImagePreset {
  return { ...BASE, bindings: [{ ...BASE.bindings[0], pricing }] }
}

describe('custom per-run image price', () => {
  it('quotes a zero price and hides it for a local model', () => {
    const preset = withPricing({ formula: 'perRun', skuRules: [], fallback: { per_run: 0 } })

    const result = quote({
      preset,
      binding: preset.bindings[0],
      ctx: imageQuoteContext(preset, CTX_INPUT),
    })

    expect(result?.total).toBe(0)
    expect(showPrice({ local: true }, result?.total ?? 0)).toBe(false)
  })

  it('returns null when the per-run table has no price', () => {
    const preset = withPricing({ formula: 'perRun', skuRules: [], fallback: {} })

    const result = quote({
      preset,
      binding: preset.bindings[0],
      ctx: imageQuoteContext(preset, CTX_INPUT),
    })

    expect(result).toBeNull()
  })
})
