/* eslint-disable max-lines -- lineup and successor cases share one preset set */

import { isNil } from 'lodash-es'
import { describe, expect, it } from 'vitest'

import { DEFAULT_VIDEO_PRESET_ID, VIDEO_PRESETS } from '../src/core/presets'
import { primaryBinding } from '../src/core/presets/common/bindings'
import { DEFAULT_IMAGE_PRESET_ID, findImagePreset, IMAGE_PRESETS } from '../src/core/presets/image'
import {
  followSuccessorId,
  resolveReuseModel,
  type ReuseImageResult,
  type SuccessorNode,
} from '../src/core/presets/model-successors'
import { reuseModelNotice } from '../src/core/presets/reuse-notice'
import { type ReuseImageOptions, reusePriceReason } from '../src/core/presets/reuse-price'
import { parseImagePricingSkus } from '../src/core/pricing/lines'
import type { PricingInfo } from '../src/core/pricing/types'
import { required } from './helpers/required'

const imageOptions = (overrides: Partial<ReuseImageOptions> = {}): ReuseImageOptions => {
  return {
    aspectRatio: '1:1',
    resolution: null,
    quality: 'auto',
    background: 'auto',
    complexity: null,
    ...overrides,
  }
}

const findNode = (nodes: Record<string, SuccessorNode>, id: string): SuccessorNode | null => {
  return nodes[id] ?? null
}

const deprecatedImageResult = (): ReuseImageResult => {
  return resolveReuseModel({
    kind: 'image',
    modelId: 'gpt-image-2.5-flare',
    options: imageOptions(),
  })
}

const NEW_IMAGE_IDS = [
  'flux-3-1-image',
  'gemini-nano-banana-3',
  'seedream-5-5',
  'minimax-h3-image',
  'muse-image-2',
] as const

const NEW_VIDEO_IDS = [
  'flux-3-1-video',
  'happywan',
  'seedance-2.5-flash',
  'seedance-2.6',
  'seedance-2.0-mini',
  'gemini-omni-1.2-flash',
  'minimax-h3',
  'minimax-h3-max',
  'muse-video-2',
] as const

const IMAGE_SUCCESSORS: Record<string, string> = {
  'flux-3-image-klein': 'flux-3-1-image',
  'gemini-2.5-flash-image': 'gemini-nano-banana-2.1',
  'gemini-3.1-flash-image': 'gemini-nano-banana-2.1',
  'gemini-3.1-flash-lite-image': 'gemini-nano-banana-2.1',
  'gemini-3-pro-image': 'gemini-nano-banana-2.1',
  'gpt-image-2': 'gpt-image-2.6-sunburst',
}

const VIDEO_SUCCESSORS: Record<string, string> = {
  'wan-3.0-prime': 'wan-3.0',
}

describe('model lineup', () => {
  it('registers every new image preset', () => {
    for (const id of NEW_IMAGE_IDS) {
      expect(findImagePreset(id)?.id, id).toBe(id)
    }
  })

  it('registers every new video preset', () => {
    for (const id of NEW_VIDEO_IDS) {
      expect(
        VIDEO_PRESETS.some((preset) => {
          return preset.id === id
        }),
        id,
      ).toBe(true)
    }
  })

  it('maps each deprecated image preset to its live successor', () => {
    for (const [id, successor] of Object.entries(IMAGE_SUCCESSORS)) {
      const preset = findImagePreset(id)

      expect(preset?.deprecated, id).toBe(true)
      expect(preset?.replacedBy, id).toBe(successor)
      expect(findImagePreset(successor)?.deprecated, successor).not.toBe(true)
    }
  })

  it('maps Wan 3.0 Prime to Wan 3.0', () => {
    for (const [id, successor] of Object.entries(VIDEO_SUCCESSORS)) {
      const preset = VIDEO_PRESETS.find((item) => {
        return item.id === id
      })

      const target = VIDEO_PRESETS.find((item) => {
        return item.id === successor
      })

      expect(preset?.deprecated, id).toBe(true)
      expect(preset?.replacedBy, id).toBe(successor)
      expect(target?.deprecated, successor).not.toBe(true)
    }
  })
})

describe('deprecated presets', () => {
  it('gives every deprecated image preset a live same-kind successor', () => {
    for (const preset of IMAGE_PRESETS) {
      if (preset.deprecated === true) {
        expect(isNil(preset.replacedBy), preset.id).toBe(false)
        expect(findImagePreset(preset.replacedBy ?? ''), preset.id).not.toBeNull()
      } else {
        expect(isNil(preset.replacedBy), preset.id).toBe(true)
      }
    }
  })

  it('gives every deprecated video preset a live same-kind successor', () => {
    for (const preset of VIDEO_PRESETS) {
      if (preset.deprecated === true) {
        expect(isNil(preset.replacedBy), preset.id).toBe(false)

        expect(
          VIDEO_PRESETS.some((item) => {
            return item.id === preset.replacedBy
          }),
          preset.id,
        ).toBe(true)
      } else {
        expect(isNil(preset.replacedBy), preset.id).toBe(true)
      }
    }
  })
})

describe('resolveReuseModel', () => {
  it('moves a deprecated image model to its newest version and keeps the options', () => {
    const result = resolveReuseModel({
      kind: 'image',
      modelId: 'gpt-image-2.5-flare',
      options: imageOptions({ quality: 'xhigh', background: 'transparent' }),
    })

    expect(result.presetId).toBe('gpt-image-2.6-flare')
    expect(result.options).toMatchObject({ quality: 'xhigh', background: 'transparent' })
    expect(result.options.complexity).toBeNull()
    expect(result.changes).toEqual([])
    expect(result.reason).toBe('same-price')
  })

  it('drops complexity when the target does not declare it', () => {
    const result = resolveReuseModel({
      kind: 'image',
      modelId: 'gpt-image-2',
      options: imageOptions({ complexity: 'high' }),
    })

    expect(result.options.complexity).toBeNull()
    expect(result.changes).toContain('Complexity removed')
  })

  it('drops complexity when the successor does not declare it', () => {
    const result = resolveReuseModel({
      kind: 'image',
      modelId: 'gpt-image-2.5-flare',
      options: imageOptions({ complexity: 'high' }),
    })

    expect(result.presetId).toBe('gpt-image-2.6-flare')
    expect(result.options.complexity).toBeNull()
    expect(result.changes).toContain('Complexity removed')
    expect(result.reason).toBe('same-price')
  })

  it('falls back to the default image model for an unknown id', () => {
    const result = resolveReuseModel({
      kind: 'image',
      modelId: 'nope',
      options: imageOptions(),
    })

    expect(result.presetId).toBe(DEFAULT_IMAGE_PRESET_ID)
  })

  it('falls back to the default video model for an unknown id', () => {
    const result = resolveReuseModel({
      kind: 'video',
      modelId: 'nope',
      options: { aspectRatio: '16:9', resolution: '720p', duration: 5, audio: false },
    })

    expect(result.presetId).toBe(DEFAULT_VIDEO_PRESET_ID)
  })
})

describe('followSuccessorId', () => {
  it('falls back when the chain loops', () => {
    const nodes: Record<string, SuccessorNode> = {
      a: { deprecated: true, replacedBy: 'b' },
      b: { deprecated: true, replacedBy: 'a' },
    }

    expect(
      followSuccessorId({
        startId: 'a',
        find: (id) => {
          return findNode(nodes, id)
        },
        defaultId: 'fallback',
      }),
    ).toBe('fallback')
  })

  it('falls back when the chain ends on a deprecated preset', () => {
    const nodes: Record<string, SuccessorNode> = {
      a: { deprecated: true, replacedBy: 'b' },
      b: { deprecated: true },
    }

    expect(
      followSuccessorId({
        startId: 'a',
        find: (id) => {
          return findNode(nodes, id)
        },
        defaultId: 'fallback',
      }),
    ).toBe('fallback')
  })

  it('falls back when a replacedBy target is missing', () => {
    const nodes: Record<string, SuccessorNode> = {
      a: { deprecated: true, replacedBy: 'gone' },
    }

    expect(
      followSuccessorId({
        startId: 'a',
        find: (id) => {
          return findNode(nodes, id)
        },
        defaultId: 'fallback',
      }),
    ).toBe('fallback')
  })
})

describe('reusePriceReason', () => {
  it('treats a change within one percent as the same price', () => {
    expect(reusePriceReason(0.06, 0.0603)).toEqual({ reason: 'same-price', priceUsd: 0.0603 })
  })

  it('reports a larger change as a different price', () => {
    expect(reusePriceReason(0.06, 0.08)).toEqual({ reason: 'price-changed', priceUsd: 0.08 })
  })

  it('falls back to deprecated without prices', () => {
    expect(reusePriceReason(null, 0.08)).toEqual({ reason: 'deprecated', priceUsd: 0.08 })
    expect(reusePriceReason(0.06, null)).toEqual({ reason: 'deprecated', priceUsd: null })
  })
})

describe('reuseModelNotice', () => {
  it('says the newer version costs the same', () => {
    const result = deprecatedImageResult()

    expect(result.reason).toBe('same-price')

    expect(reuseModelNotice(result, 'gpt-image-2.5-flare')).toBe(
      'Switched to GPT Image 2.6 Flare, the newer version at the same price.',
    )
  })

  it('names the old price and the new estimate when the price changed', () => {
    const result: ReuseImageResult = {
      ...deprecatedImageResult(),
      reason: 'price-changed',
      priceUsd: 0.06,
    }

    expect(reuseModelNotice(result, 'gpt-image-2.5-flare')).toBe(
      'GPT Image 2.5 Flare was replaced by GPT Image 2.6 Flare. The price changed to ≈ $0.06.',
    )
  })

  it('shows an exact changed price when the live quote is not approximate', () => {
    const result: ReuseImageResult = {
      ...deprecatedImageResult(),
      reason: 'price-changed',
      priceUsd: 0.06,
      isApproximate: false,
    }

    expect(reuseModelNotice(result, 'gpt-image-2.5-flare')).toBe(
      'GPT Image 2.5 Flare was replaced by GPT Image 2.6 Flare. The price changed to $0.06.',
    )
  })

  it('says the old model is gone when there is no price data', () => {
    const result: ReuseImageResult = {
      ...deprecatedImageResult(),
      reason: 'deprecated',
      priceUsd: null,
    }

    expect(reuseModelNotice(result, 'gpt-image-2.5-flare')).toBe(
      'GPT Image 2.5 Flare is no longer offered. Switched to GPT Image 2.6 Flare.',
    )
  })

  it('adds the changed options as one short line', () => {
    const result = resolveReuseModel({
      kind: 'image',
      modelId: 'gpt-image-2.5-flare',
      options: imageOptions({ complexity: 'high' }),
    })

    expect(reuseModelNotice(result, 'gpt-image-2.5-flare')).toBe(
      'Switched to GPT Image 2.6 Flare, the newer version at the same price. Complexity removed.',
    )
  })

  it('shows the old value of a changed option', () => {
    const result: ReuseImageResult = {
      ...deprecatedImageResult(),
      changes: ['Quality: max is now high'],
    }

    expect(reuseModelNotice(result, 'gpt-image-2.5-flare')).toBe(
      'Switched to GPT Image 2.6 Flare, the newer version at the same price. Quality: max is now high.',
    )
  })

  it('returns null when the model did not change', () => {
    const result = resolveReuseModel({
      kind: 'image',
      modelId: 'gpt-image-2.6-flare',
      options: imageOptions(),
    })

    expect(result.reason).toBeNull()
    expect(reuseModelNotice(result, 'gpt-image-2.6-flare')).toBeNull()
  })
})

describe('live reuse pricing', () => {
  it('marks a live target quote exact when live pricing is supplied', () => {
    const target = required(findImagePreset('flux-3-1-image'), 'flux-3-1-image')
    const binding = primaryBinding(target)
    const fallback = binding.pricing.fallback
    const parsed = parseImagePricingSkus(fallback)

    const pricing: PricingInfo = {
      skus: fallback,
      listSkus: fallback,
      lines: parsed.lines,
      listLines: parsed.lines,
      discount: 0,
      source: 'live',
      fetchedAt: '2026-12-18T00:00:00.000Z',
    }

    const result = resolveReuseModel({
      kind: 'image',
      modelId: 'flux-3-image-klein',
      options: imageOptions(),
      pricing,
    })

    expect(result.isApproximate).toBe(false)
  })
})
