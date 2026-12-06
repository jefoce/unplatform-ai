import { isNil } from 'lodash-es'
import { describe, expect, it } from 'vitest'

import { DEFAULT_VIDEO_PRESET_ID, VIDEO_PRESETS } from '../src/core/presets'
import { DEFAULT_IMAGE_PRESET_ID, findImagePreset, IMAGE_PRESETS } from '../src/core/presets/image'
import {
  followSuccessorId,
  resolveReuseModel,
  reuseInputFor,
  type ReuseImageResult,
  type SuccessorNode,
} from '../src/core/presets/model-successors'
import type { GenerationInput } from '../src/core/schemas/generation-record'
import type { ImageGenerationInput } from '../src/core/schemas/image-record'
import { reuseModelNotice } from '../src/core/presets/reuse-notice'
import { type ReuseImageOptions, reusePriceReason } from '../src/core/presets/reuse-price'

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

const videoInput = (overrides: Partial<GenerationInput> = {}): GenerationInput => {
  return {
    presetId: DEFAULT_VIDEO_PRESET_ID,
    tab: 'frames',
    prompt: 'a prompt',
    audio: false,
    duration: 5,
    aspectRatio: '16:9',
    resolution: '720p',
    frames: { start: null, end: null },
    references: [],
    seed: null,
    ...overrides,
  }
}

const imageInput = (overrides: Partial<ImageGenerationInput> = {}): ImageGenerationInput => {
  return {
    presetId: DEFAULT_IMAGE_PRESET_ID,
    prompt: 'a prompt',
    count: 1,
    aspectRatio: '1:1',
    resolution: null,
    quality: 'auto',
    background: 'auto',
    complexity: null,
    references: [],
    seed: null,
    ...overrides,
  }
}

describe('reuseInputFor', () => {
  it('maps a video input onto the resolved model and options', () => {
    const input = videoInput({ presetId: 'nope' })
    const reused = reuseInputFor(input)

    expect(reused.input.presetId).toBe(reused.result.presetId)
    expect(reused.input.aspectRatio).toBe(reused.result.options.aspectRatio)
    expect(reused.input.resolution).toBe(reused.result.options.resolution)
    expect(reused.input.duration).toBe(reused.result.options.duration)
    expect(reused.input.audio).toBe(reused.result.options.audio)
    expect(reused.input.frames).toEqual(input.frames)
    expect(reused.input.references).toEqual(input.references)
  })

  it('maps an image input onto the resolved model and options', () => {
    const input = imageInput({ presetId: 'nope', complexity: 'high' })
    const reused = reuseInputFor(input)

    expect(reused.input.presetId).toBe(reused.result.presetId)
    expect(reused.input.aspectRatio).toBe(reused.result.options.aspectRatio)
    expect(reused.input.resolution).toBe(reused.result.options.resolution)
    expect(reused.input.quality).toBe(reused.result.options.quality)
    expect(reused.input.background).toBe(reused.result.options.background)
    expect(reused.input.complexity).toBe(reused.result.options.complexity)
    expect(reused.input.references).toEqual(input.references)
  })

  it('gives every caller the same resolved input for the same source', () => {
    const input = videoInput({ presetId: 'nope' })
    const first = reuseInputFor(input).input
    const second = reuseInputFor(input).input

    expect(first).toEqual(second)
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
      'GPT Image 2.5 Flare was replaced by GPT Image 2.6 Flare. The price changed to ~$0.06.',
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
