import { describe, expect, it } from 'vitest'

import { DEFAULT_VIDEO_PRESET_ID } from '../src/core/presets'
import { DEFAULT_IMAGE_PRESET_ID } from '../src/core/presets/image'
import { reuseInputFor } from '../src/core/presets/reuse-input'
import type { GenerationInput } from '../src/core/schemas/generation-record'
import type { ImageGenerationInput } from '../src/core/schemas/image-record'
import { normalizedImageDraft } from '../src/features/image-generator/image-draft'

const videoInput = (overrides: Partial<GenerationInput> = {}): GenerationInput => {
  return {
    presetId: DEFAULT_VIDEO_PRESET_ID,
    tab: 'frames',
    prompt: 'a prompt',
    audio: false,
    duration: 5,
    aspectRatio: '16:9',
    resolution: '720p',
    quality: null,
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

  it('resolves a deprecated image id to the same options as reuseInputFor', () => {
    const input = imageInput({
      presetId: 'gpt-image-2.5-flare',
      quality: 'xhigh',
      background: 'transparent',
    })

    const reused = reuseInputFor(input)
    const draft = normalizedImageDraft({ ...input, maskDoc: null })

    expect({
      presetId: draft.presetId,
      aspectRatio: draft.aspectRatio,
      resolution: draft.resolution,
      quality: draft.quality,
      background: draft.background,
      complexity: draft.complexity,
    }).toEqual({ presetId: reused.result.presetId, ...reused.result.options })
  })
})
