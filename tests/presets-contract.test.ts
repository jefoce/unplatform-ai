import { describe, expect, it } from 'vitest'

import { MEDIA_KINDS } from '../src/core/media/media-types'
import { aspectAllowed } from '../src/core/media/output-size'
import { minDuration, VIDEO_PRESETS } from '../src/core/presets'
import { primaryBinding } from '../src/core/presets/common/bindings'
import { IMAGE_PRESETS } from '../src/core/presets/image'
import type { VideoPreset } from '../src/core/presets/video/types'
import { parseImagePricingSkus, parseVideoPricingSkus } from '../src/core/pricing/lines'

/** Per-family expectations the contract pins. Custom presets arrive with the adapters. */
const FAMILY_CONTRACT: Partial<Record<VideoPreset['family'], { idPrefix: string; icon: string }>> =
  {
    wan: { idPrefix: '', icon: 'sparkles' },
    seedance: { idPrefix: 'seedance-', icon: 'audio-lines' },
    flux: { idPrefix: 'flux-', icon: 'sparkles' },
    gemini: { idPrefix: 'gemini-', icon: 'sparkles' },
    minimax: { idPrefix: 'minimax-', icon: 'audio-lines' },
    meta: { idPrefix: '', icon: 'sparkles' },
  }

describe('preset contract', () => {
  it('keeps defaults inside their lists', () => {
    for (const preset of VIDEO_PRESETS) {
      const min = minDuration(preset)

      expect(preset.aspectRatios, preset.id).toContain(preset.defaultAspectRatio)
      expect(preset.resolutions, preset.id).toContain(preset.defaultResolution)
      expect(preset.duration.default, preset.id).toBeGreaterThanOrEqual(min)
      expect(preset.duration.default, preset.id).toBeLessThanOrEqual(preset.duration.max)

      if (preset.duration.options) {
        expect(preset.duration.options, preset.id).toContain(preset.duration.default)
      }
    }
  })

  it('keeps every duration option inside min and max', () => {
    for (const preset of VIDEO_PRESETS) {
      for (const option of preset.duration.options ?? []) {
        expect(option, `${preset.id} ${option}s`).toBeGreaterThanOrEqual(preset.duration.min)
        expect(option, `${preset.id} ${option}s`).toBeLessThanOrEqual(preset.duration.max)
      }
    }
  })

  it('has a size for every allowed aspect and resolution pair', () => {
    for (const preset of VIDEO_PRESETS) {
      if (!preset.outputSizes) {
        continue
      }

      for (const resolution of preset.resolutions) {
        for (const aspect of preset.aspectRatios) {
          const isAllowed = aspectAllowed({ preset, resolution, aspect })
          const isSized = Boolean(preset.outputSizes[resolution]?.[aspect])

          expect(isSized, `${preset.id} ${resolution} ${aspect}`).toBe(isAllowed)
        }
      }
    }
  })

  it('has a parsed fallback line table for every billed video preset', () => {
    for (const preset of VIDEO_PRESETS) {
      const pricing = primaryBinding(preset).pricing

      expect(pricing.billing, preset.id).toBeDefined()

      const parsed = parseVideoPricingSkus(pricing.fallback)

      expect(parsed.unknownKeys, preset.id).toEqual([])
      expect(parsed.lines.length, preset.id).toBeGreaterThan(0)
    }
  })

  it('has a parsed fallback line table for every billed image preset', () => {
    for (const preset of IMAGE_PRESETS) {
      const pricing = primaryBinding(preset).pricing

      expect(pricing.billing, preset.id).toBeDefined()

      const parsed = parseImagePricingSkus(pricing.fallback)

      expect(parsed.unknownKeys, preset.id).toEqual([])
      expect(parsed.lines.length, preset.id).toBeGreaterThan(0)
    }
  })
})

describe('billing preset contract', () => {
  it('uses only billing models on shipped presets', () => {
    for (const preset of [...VIDEO_PRESETS, ...IMAGE_PRESETS]) {
      const pricing = primaryBinding(preset).pricing

      expect(pricing.billing, preset.id).toBeDefined()
      expect(pricing.formula, preset.id).toBeUndefined()
      expect(pricing.skuRules, preset.id).toBeUndefined()
    }
  })

  it('declares a reference video billing factor', () => {
    for (const preset of VIDEO_PRESETS) {
      expect(primaryBinding(preset).pricing.referenceVideoFactor, preset.id).toBeGreaterThanOrEqual(
        0,
      )
    }
  })

  it('has limits for every enabled reference kind', () => {
    for (const preset of VIDEO_PRESETS) {
      for (const kind of MEDIA_KINDS) {
        if (preset.references[kind] === 0) {
          continue
        }

        expect(preset.referenceLimits?.[kind], `${preset.id} ${kind}`).toBeDefined()
      }
    }
  })

  it('sets family and icon', () => {
    for (const preset of VIDEO_PRESETS) {
      const contract = FAMILY_CONTRACT[preset.family]

      expect(preset.id.startsWith(contract?.idPrefix ?? ''), preset.id).toBe(true)
      expect(preset.icon, preset.id).toBe(contract?.icon)
    }
  })

  it('has unique ids and slugs', () => {
    const ids = VIDEO_PRESETS.map((preset) => {
      return preset.id
    })

    const slugs = VIDEO_PRESETS.map((preset) => {
      return primaryBinding(preset).modelId
    })

    expect(new Set(ids).size).toBe(ids.length)
    expect(new Set(slugs).size).toBe(slugs.length)
  })
})
