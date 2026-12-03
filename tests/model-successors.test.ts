import { isNil } from 'lodash-es'
import { describe, expect, it } from 'vitest'

import { DEFAULT_VIDEO_PRESET_ID, VIDEO_PRESETS } from '../src/core/presets'
import { DEFAULT_IMAGE_PRESET_ID, findImagePreset, IMAGE_PRESETS } from '../src/core/presets/image'
import {
  followSuccessorId,
  resolveReuseModel,
  type ReuseImageOptions,
  reuseModelNotice,
  type SuccessorNode,
} from '../src/core/presets/model-successors'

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

describe('reuseModelNotice', () => {
  it('names the successor and the deprecated model', () => {
    const result = resolveReuseModel({
      kind: 'image',
      modelId: 'gpt-image-2.5-flare',
      options: imageOptions(),
    })

    expect(reuseModelNotice(result, 'gpt-image-2.5-flare')).toBe(
      'Reused with GPT Image 2.6 Flare. GPT Image 2.5 Flare is deprecated.',
    )
  })

  it('returns null when the model did not change', () => {
    const result = resolveReuseModel({
      kind: 'image',
      modelId: 'gpt-image-2.6-flare',
      options: imageOptions(),
    })

    expect(reuseModelNotice(result, 'gpt-image-2.6-flare')).toBeNull()
  })
})
