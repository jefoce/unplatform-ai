import { describe, expect, it } from 'vitest'

import {
  isToolKindForMedia,
  TOOL_CATALOG,
  toolKindForRole,
  toolKindsForMedia,
} from '@/core/tools/tool-catalog'
import { isVideoToolRole } from '@/core/tools/tool-types'

describe('tool catalog', () => {
  it('lists the menu kinds in catalog order', () => {
    expect(toolKindsForMedia('image')).toEqual([
      'upscale',
      'remove_background',
      'clean_up',
      'restore',
      'blur_background',
      'mask',
    ])

    expect(toolKindsForMedia('video')).toEqual(['upscale', 'remove_background', 'smooth_motion'])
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
})
