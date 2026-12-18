import { describe, expect, it } from 'vitest'

import { findPreset } from '../src/core/presets'
import { primaryBinding } from '../src/core/presets/common/bindings'
import { fromPrice, fromPriceText } from '../src/core/pricing/from-price'
import { videoFormulaIsApproximate } from '../src/core/pricing/video-rate'
import { imagePreset } from './helpers/image-presets'
import { required } from './helpers/required'

describe('fromPrice', () => {
  it('falls back when the live table lacks the preset price key', () => {
    const preset = required(findPreset('flux-3-1-video'), 'flux-3-1-video')

    // The live catalog keys differ from the preset fallback, so only the fallback prices it.
    const price = fromPrice({
      kind: 'video',
      preset,
      skus: { cents_per_second_output_720p: 0.99 },
    })

    // High quality at 720p is the cheapest FLUX 3.1 Video fallback line.
    expect(price?.usd).toBeCloseTo(0.12, 8)
  })

  it('marks a token-priced video rate as approximate', () => {
    const preset = required(findPreset('seedance-2.5-flash'), 'seedance-2.5-flash')
    const price = fromPrice({ kind: 'video', preset })

    expect(price?.isApproximate).toBe(true)
    expect(fromPriceText(price)).toMatch(/^from ≈ \$/u)
  })

  it('marks a live per-second video rate as exact', () => {
    const preset = required(findPreset('wan-3.0'), 'wan-3.0')
    const skus = primaryBinding(preset).pricing.fallback
    const price = fromPrice({ kind: 'video', preset, skus, source: 'live' })

    expect(price?.isApproximate).toBe(false)
    expect(fromPriceText(price)).toMatch(/^from \$/u)
  })


  it('marks image rows approximate without a live source and exact for live lines', () => {
    const preset = imagePreset('seedream-5-0-flash')
    const skus = { output_image_base_image: 0.018, input_image_base_image: 0 }
    const fallback = fromPrice({ kind: 'image', preset, skus })

    expect(fallback?.isApproximate).toBe(true)
    expect(fromPriceText(fallback)).toMatch(/^from ≈ \$/u)

    const live = fromPrice({ kind: 'image', preset, skus, source: 'live' })

    expect(live?.isApproximate).toBe(false)
    expect(fromPriceText(live)).toMatch(/^from \$/u)
  })

  it('derives the discount from list and current quote values', () => {
    const preset = required(findPreset('wan-3.0'), 'wan-3.0')

    const price = fromPrice({
      kind: 'video',
      preset,
      skus: { duration_seconds_480p: 0.05 },
      listSkus: { duration_seconds_480p: 0.1 },
      source: 'live',
    })

    expect(price?.usd).toBeCloseTo(0.05)
    expect(price?.listUsd).toBeCloseTo(0.1)
    expect(price?.discount).toBeCloseTo(0.5)
  })

  it('derives an image discount from list and current quote values', () => {
    const preset = imagePreset('seedream-5-0-flash')

    const price = fromPrice({
      kind: 'image',
      preset,
      skus: { output_image_base_image: 0.018, input_image_base_image: 0 },
      listSkus: { output_image_base_image: 0.036, input_image_base_image: 0 },
      source: 'live',
    })

    expect(price?.usd).toBeCloseTo(0.018)
    expect(price?.listUsd).toBeCloseTo(0.036)
    expect(price?.discount).toBeCloseTo(0.5)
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
