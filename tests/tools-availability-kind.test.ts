import { describe, expect, it } from 'vitest'

import { videoVariantOf } from '@/core/tools/tool-types'
import { customToolEntries } from '@/server/services/custom-tool-availability'
import { availableBuiltinTools } from '@/server/services/tool-availability'

import { customModel } from './helpers/custom-models'

const VIDEO_UPSCALER = customModel({
  id: 'upscale-video-x',
  name: 'Video Upscaler',
  kind: 'video',
  role: 'upscale',
  input_kind: 'video',
})

const EMPTY_SIZE_TABLE = {
  defaultResolution: '',
  defaultAspectRatio: '',
  sizes: {},
}

describe('tool availability by kind', () => {
  it('offers the image upscaler while its pack is installed or downloadable', () => {
    const base = {
      role: 'upscale',
      modelId: 'realesr-general-x4v3',
      title: 'Upscaler',
      kind: 'image',
    } as const

    const entries = availableBuiltinTools([
      { ...base, pack: { installed: true, downloadable: false } },
      { ...base, pack: { installed: false, downloadable: true } },
      { ...base, pack: { installed: false, downloadable: false } },
    ])

    expect(entries).toHaveLength(2)

    expect(
      entries.every((entry) => {
        return entry.kind === 'image'
      }),
    ).toBe(true)
  })

  it('lists a custom video upscaler only with input_kind video and range.v1', () => {
    const entries = customToolEntries({
      endpointId: 'endpoint-1',
      features: ['tools.v1', 'range.v1'],
      models: [VIDEO_UPSCALER],
    })

    expect(entries).toEqual([
      {
        role: 'upscale_video',
        engine: 'custom',
        endpointId: 'endpoint-1',
        modelId: VIDEO_UPSCALER.id,
        title: VIDEO_UPSCALER.name,
        kind: 'video',
        maskMax: 0,
        priceUsd: null,
        tier: null,
        installed: true,
        outdated: false,
        minFreeMemoryMb: null,
        sizeBytes: null,
        sizeTable: EMPTY_SIZE_TABLE,
        toolOptions: [],
        restore: null,
        fps: null,
        reason: null,
      },
    ])
  })

  it('hides a video upscaler without range.v1', () => {
    const entries = customToolEntries({
      endpointId: 'endpoint-1',
      features: ['tools.v1'],
      models: [VIDEO_UPSCALER],
    })

    expect(entries).toEqual([])
  })

  it('hides a video upscaler whose input_kind is not video', () => {
    const entries = customToolEntries({
      endpointId: 'endpoint-1',
      features: ['tools.v1', 'range.v1'],
      models: [{ ...VIDEO_UPSCALER, input_kind: 'image' }],
    })

    expect(entries).toEqual([])
  })
})

describe('custom image upscaler availability', () => {
  it('keeps a custom image upscaler regardless of range.v1', () => {
    const entries = customToolEntries({
      endpointId: 'endpoint-1',
      features: ['tools.v1'],
      models: [
        customModel({
          id: 'upscale-image-x',
          name: 'Image Upscaler',
          role: 'upscale',
        }),
      ],
    })

    expect(entries).toHaveLength(1)
    expect(entries[0]?.kind).toBe('image')
  })
})

describe('video tool roles', () => {
  it('maps the image roles that have a video variant', () => {
    expect(videoVariantOf('upscale')).toBe('upscale_video')
    expect(videoVariantOf('remove_background')).toBe('remove_background_video')
    expect(videoVariantOf('restore')).toBe('restore_video')
  })

  it('returns null for a role without a video variant', () => {
    expect(videoVariantOf('smooth_motion')).toBeNull()
  })
})

describe('custom tool v2 features', () => {
  it('reads v2 roles and options only when tools.v2 is present', () => {
    const base = customModel()

    const model = customModel({
      id: 'restore-x',
      role: 'restore',
      capabilities: {
        ...base.capabilities,
        tool_options: [{ name: 'strength', kind: 'number' }],
      },
    })

    const v1 = customToolEntries({
      endpointId: 'endpoint-1',
      features: ['tools.v1'],
      models: [model],
    })

    expect(v1).toEqual([])

    const v2 = customToolEntries({
      endpointId: 'endpoint-1',
      features: ['tools.v1', 'tools.v2'],
      models: [model],
    })

    expect(v2[0]?.toolOptions).toEqual([{ name: 'strength', kind: 'number' }])
  })
})
