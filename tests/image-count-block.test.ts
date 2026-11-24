import { describe, expect, it, vi } from 'vitest'

import type * as MaskAreas from '@/core/mask/areas'
import type { MaskDoc } from '@/core/mask/areas'
import type { ImagePreset } from '@/core/presets/image/types'
import { imageCountBlockReason } from '@/features/image-generator/image-count-block'
import { GUIDE_MASK_WARNING, maskCardWarning } from '@/features/image-generator/preset'

import { GEMINI_25_FLASH_IMAGE } from '../src/core/presets/image/gemini/gemini-2.5-flash-image'
import { SEEDREAM_5_FLASH } from '../src/core/presets/image/seedream/seedream-5-0-flash'

vi.mock('@/core/mask/areas', async (importOriginal) => {
  const actual = await importOriginal<typeof MaskAreas>()

  return {
    ...actual,
    migrateMaskDraft: (value: unknown) => {
      return value as MaskDoc | null
    },
    maskAreaNumber: () => {
      return 1
    },
    maskRefUsages: () => {
      return []
    },
  }
})

function blockFor(preset: ImagePreset, refCount: number, areaCount: number): string | null {
  return imageCountBlockReason({ preset, refCount, areaCount })
}

describe('image count block', () => {
  it('blocks a guide transport that needs one image more than the model takes', () => {
    // Gemini takes 3 images, so source plus guide plus two refs is one too many.
    expect(blockFor(GEMINI_25_FLASH_IMAGE, 2, 1)).toBe(
      'This model takes up to 3 images. Remove a reference or an area.',
    )
  })

  it('allows a guide transport that fits the model exactly', () => {
    expect(blockFor(GEMINI_25_FLASH_IMAGE, 1, 1)).toBeNull()
  })

  it('uses the model reference cap as the limit', () => {
    expect(blockFor(SEEDREAM_5_FLASH, 13, 1)).toBe(
      'This model takes up to 14 images. Remove a reference or an area.',
    )

    expect(blockFor(SEEDREAM_5_FLASH, 12, 1)).toBeNull()
  })
})

describe('mask card warning', () => {
  it('warns on guide models', () => {
    expect(maskCardWarning(GEMINI_25_FLASH_IMAGE, 1)).toBe(GUIDE_MASK_WARNING)
  })
})
