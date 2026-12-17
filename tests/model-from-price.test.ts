import { describe, expect, it } from 'vitest'

import { findPreset } from '../src/core/presets'
import { primaryBinding } from '../src/core/presets/common/bindings'
import { fromPrice, fromPriceText } from '../src/core/pricing/from-price'
import { videoFormulaIsApproximate } from '../src/core/pricing/quote'
import { required } from './helpers/required'

function fallbackRate(presetId: string): number {
  const preset = required(findPreset(presetId), presetId)
  const fallback = primaryBinding(preset).pricing.fallback

  const rates = Object.entries(fallback)
    .filter(([key]) => {
      return key.startsWith('duration_seconds_')
    })
    .map(([, value]) => {
      return value
    })

  return Math.min(...rates)
}

describe('fromPrice', () => {
  it('falls back when the live table lacks the preset price key', () => {
    const preset = required(findPreset('flux-3-1-video'), 'flux-3-1-video')

    // The live catalog keys differ from the preset fallback, so only the fallback prices it.
    const price = fromPrice({
      kind: 'video',
      preset,
      skus: { cents_per_second_output_720p: 0.99 },
    })

    expect(price?.usd).toBe(fallbackRate('flux-3-1-video'))
  })

  it('marks a token-priced video rate as approximate', () => {
    const preset = required(findPreset('seedance-2.5-flash'), 'seedance-2.5-flash')
    const price = fromPrice({ kind: 'video', preset })

    expect(price?.isApproximate).toBe(true)
    expect(fromPriceText(price)).toMatch(/^from ≈ \$/u)
  })

  it('marks a per-second video rate as exact', () => {
    const preset = required(findPreset('wan-3.0'), 'wan-3.0')
    const price = fromPrice({ kind: 'video', preset })

    expect(price?.isApproximate).toBe(false)
    expect(fromPriceText(price)).toMatch(/^from \$/u)
  })

  it('marks token pricing as approximate and per-second pricing as exact', () => {
    const wan = required(findPreset('wan-3.0'), 'wan-3.0')
    const token = required(findPreset('seedance-2.5-flash'), 'seedance-2.5-flash')

    expect(videoFormulaIsApproximate(primaryBinding(wan).pricing)).toBe(false)
    expect(videoFormulaIsApproximate(primaryBinding(token).pricing)).toBe(true)
  })

  it('says Price unknown instead of leaving the label blank', () => {
    expect(fromPriceText(null)).toBe('Price unknown')
  })
})
