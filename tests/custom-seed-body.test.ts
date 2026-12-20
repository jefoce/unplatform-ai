import { describe, expect, it } from 'vitest'

import { getPreset } from '@/core/presets'
import type { ImagePreset } from '@/core/presets/image/types'
import type { VideoPreset } from '@/core/presets/video/types'
import type { ImageGenerationInput } from '@/core/schemas/image-record'
import { buildImageBody, buildVideoBody } from '@/server/providers/custom/body'

import { imagePreset } from './helpers/image-presets'

function imageInput(preset: ImagePreset): ImageGenerationInput {
  return {
    presetId: preset.id,
    prompt: 'a cat',
    count: 4,
    aspectRatio: '1:1',
    resolution: preset.defaultResolution,
    quality: null,
    background: null,
    references: [],
    seed: 42,
  }
}

function customImagePreset(isSeeded: boolean): ImagePreset {
  const base = imagePreset('seedream-5-0-pro')

  const params = base.params.filter((param) => {
    return param !== 'seed'
  })

  return {
    ...base,
    id: `custom.ep1.image-${String(isSeeded)}`,
    family: 'custom',
    maxN: 4,
    seed: isSeeded,
    params: isSeeded ? [...params, 'seed'] : params,
  }
}

function customVideoPreset(isSeeded: boolean): VideoPreset {
  const base = getPreset('wan-3.0')

  return { ...base, id: `custom.ep1.video-${String(isSeeded)}`, family: 'custom', seed: isSeeded }
}

describe('custom request body seed', () => {
  it('sends the seed and count for a seeded custom image model', () => {
    const preset = customImagePreset(true)
    const body = buildImageBody({ preset, input: imageInput(preset), references: [] })

    expect(body.n).toBe(4)
    expect(body.seed).toBe(42)
  })

  it('omits the seed for a seedless custom image model', () => {
    const preset = customImagePreset(false)
    const body = buildImageBody({ preset, input: imageInput(preset), references: [] })

    expect(body.n).toBe(4)
    expect(body).not.toHaveProperty('seed')
  })

  it('sends the seed for a seeded custom video model', () => {
    const preset = customVideoPreset(true)

    const body = buildVideoBody({
      preset,
      input: {
        presetId: preset.id,
        tab: 'frames',
        prompt: 'a cat',
        audio: false,
        duration: 5,
        aspectRatio: '16:9',
        resolution: '720p',
        quality: null,
        frames: { start: null, end: null },
        references: [],
        seed: 42,
      },
      media: {},
    })

    expect(body.seed).toBe(42)
  })

  it('omits the seed for a seedless custom video model', () => {
    const preset = customVideoPreset(false)

    const body = buildVideoBody({
      preset,
      input: {
        presetId: preset.id,
        tab: 'frames',
        prompt: 'a cat',
        audio: false,
        duration: 5,
        aspectRatio: '16:9',
        resolution: '720p',
        quality: null,
        frames: { start: null, end: null },
        references: [],
        seed: 42,
      },
      media: {},
    })

    expect(body).not.toHaveProperty('seed')
  })
})
