import { describe, expect, it } from 'vitest'

import { plural } from '@/core/text'
import { upscaleTitle } from '@/features/history/selection/SelectionToolbarActions'
import { referenceLimitClause } from '@/features/shared/reference-text'

describe('plural', () => {
  it('keeps a single item singular', () => {
    expect(plural(1, 'reference')).toBe('1 reference')
    expect(plural(1, 'image')).toBe('1 image')
  })

  it('pluralizes zero and many', () => {
    expect(plural(0, 'image')).toBe('0 images')
    expect(plural(2, 'reference')).toBe('2 references')
  })
})

describe('selection titles', () => {
  it('uses the singular for one selected image', () => {
    expect(upscaleTitle({ canUpscale: true, upscaleCount: 1, reason: null })).toBe(
      'Upscale 1 selected image',
    )
  })

  it('uses the plural for many selected images', () => {
    expect(upscaleTitle({ canUpscale: true, upscaleCount: 3, reason: null })).toBe(
      'Upscale 3 selected images',
    )
  })
})

describe('reference limit clause', () => {
  it('does not say one references', () => {
    expect(referenceLimitClause(1)).toBe('takes up to 1 reference')
    expect(referenceLimitClause(2)).toBe('takes up to 2 references')
  })
})
