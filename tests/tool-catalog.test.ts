import { describe, expect, it } from 'vitest'

import {
  isToolKindForMedia,
  TOOL_CATALOG,
  toolKindForRole,
  toolKindsForMedia,
} from '@/core/tools/tool-catalog'
import { isVideoToolRole } from '@/core/tools/tool-types'
import { LOCAL_TOOL_RUNNERS } from '@/server/jobs/tool-registry'

describe('tool catalog', () => {
  it('lists the menu kinds in catalog order', () => {
    expect(toolKindsForMedia('image')).toEqual([
      'upscale',
      'remove_background',
      'clean_up',
      'restore',
      'blur_background',
      'depth_map',
      'grade',
      'mask',
    ])

    expect(toolKindsForMedia('video')).toEqual([
      'upscale',
      'remove_background',
      'restore',
      'smooth_motion',
      'depth_map',
      'grade',
    ])
  })

  it('reads video support from the video roles', () => {
    expect(isToolKindForMedia('upscale', 'video')).toBe(true)
    expect(isToolKindForMedia('remove_background', 'video')).toBe(true)
    expect(isToolKindForMedia('mask', 'video')).toBe(false)
    expect(toolKindForRole('remove_background_video')).toBe('remove_background')
  })

  it('reads the video role through the shared helper', () => {
    expect(isVideoToolRole('upscale_video')).toBe(true)
    expect(isVideoToolRole('remove_background_video')).toBe(true)
    expect(isVideoToolRole('upscale')).toBe(false)
  })

  it('keeps the mask menu verb short', () => {
    expect(TOOL_CATALOG.mask.verb).toBe('Mask')
    expect(TOOL_CATALOG.mask.label).toBe('Mask edit')
  })

  it('gives Depth map an image and a video role', () => {
    expect(TOOL_CATALOG.depth_map.label).toBe('Depth map')
    expect(TOOL_CATALOG.depth_map.roles).toEqual(['depth_map', 'depth_map_video'])
    expect(toolKindForRole('depth_map_video')).toBe('depth_map')
    expect(isVideoToolRole('depth_map_video')).toBe(true)
  })

  it('registers a runner for every catalog role', () => {
    for (const entry of Object.values(TOOL_CATALOG)) {
      for (const role of entry.roles) {
        expect(typeof LOCAL_TOOL_RUNNERS[role], role).toBe('function')
      }
    }
  })
})
