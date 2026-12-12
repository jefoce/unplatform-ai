import { describe, expect, it } from 'vitest'

import {
  buildMaskGuidePrompt,
  isValidRegionCount,
  linkRegionRef,
  type MaskRegion,
  regionForRef,
  regionRefs,
  regionsFromCount,
  unlinkRegionRef,
} from '@/core/mask/regions'
import { findImagePreset } from '@/core/presets/image'
import type { ImagePreset } from '@/core/presets/image/types'
import type { RefSlot } from '@/core/prompt-tokens'

const preset = findImagePreset('gemini-3.1-flash-image') as ImagePreset
const regions = regionsFromCount(2)

const slots = new Map<string, RefSlot>([
  ['ref-a', { kind: 'image', n: 2 }],
  ['ref-b', { kind: 'image', n: 3 }],
])

describe('mask regions', () => {
  it('links a ref to one region', () => {
    const linked = linkRegionRef({ regions, regionIndex: 1, refId: 'ref-a' })

    expect(regionRefs(linked, 1)).toEqual(['ref-a'])
    expect(regionForRef(linked, 'ref-a')?.index).toBe(1)
  })

  it('moves a ref when it links to another region', () => {
    const linked = linkRegionRef({ regions, regionIndex: 1, refId: 'ref-a' })
    const moved = linkRegionRef({ regions: linked, regionIndex: 2, refId: 'ref-a' })

    expect(regionRefs(moved, 1)).toEqual([])
    expect(regionRefs(moved, 2)).toEqual(['ref-a'])
    expect(regionForRef(moved, 'ref-a')?.index).toBe(2)
  })

  it('unlinks a ref from a region', () => {
    const linked = linkRegionRef({ regions, regionIndex: 1, refId: 'ref-a' })
    const removed = unlinkRegionRef({ regions: linked, regionIndex: 1, refId: 'ref-a' })

    expect(regionRefs(removed, 1)).toEqual([])
  })

  it('validates numbered regions without repeats', () => {
    const first: MaskRegion = { index: 1, maskId: 'mask-1', refIds: [] }
    const second: MaskRegion = { index: 2, maskId: 'mask-2', refIds: [] }

    expect(isValidRegionCount([first, second])).toBe(true)
    expect(isValidRegionCount([first, { ...second, index: 1 }])).toBe(false)
    expect(isValidRegionCount([{ ...first, index: 9 }])).toBe(false)
  })
})

describe('mask guide prompt', () => {
  it('fills the guide text for two regions', () => {
    const first = linkRegionRef({ regions, regionIndex: 1, refId: 'ref-a' })
    const linked = linkRegionRef({ regions: first, regionIndex: 2, refId: 'ref-b' })

    expect(buildMaskGuidePrompt({ preset, regions: linked, slots, transport: 'guide' })).toBe(
      [
        'Image 1 is the photo to edit. Image 2 marks each area with a red outline, a red tint and a number. Change only inside the red-outlined area N. Fit the change fully inside its outline. Keep everything outside the areas unchanged.',
        'Area 1: <use image 2>',
        'Area 2: <use image 3>',
        'Do not draw the red outline, the red tint or the numbers.',
      ].join('\n'),
    )
  })

  it('uses the preset reference label', () => {
    const custom = { ...preset, refLabel: '<image_{n}>', refLabels: undefined }
    const linked = linkRegionRef({ regions, regionIndex: 1, refId: 'ref-a' })

    expect(
      buildMaskGuidePrompt({ preset: custom, regions: linked, slots, transport: 'guide' }),
    ).toBe(
      [
        'Image 1 is the photo to edit. Image 2 marks each area with a red outline, a red tint and a number. Change only inside the red-outlined area N. Fit the change fully inside its outline. Keep everything outside the areas unchanged.',
        'Area 1: <use <image_2>>',
        'Area 2: <describe the change>',
        'Do not draw the red outline, the red tint or the numbers.',
      ].join('\n'),
    )
  })

  it('drops the guide sentence for native masks', () => {
    const linked = linkRegionRef({ regions: regionsFromCount(1), regionIndex: 1, refId: 'ref-a' })

    expect(
      buildMaskGuidePrompt({ preset, regions: linked, slots, transport: 'native-union' }),
    ).toBe('Area 1: <use image 2>')
  })
})
