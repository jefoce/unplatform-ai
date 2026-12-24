import { describe, expect, it } from 'vitest'

import { iconOfBase } from '@/core/mlx/model-icon'
import { IMAGE_PRESETS, VIDEO_PRESETS } from '@/core/mlx/model-presets'

/** The icon set has none for these makers. */
const PLAIN = ['boogu', 'circlestone-labs', 'openmoss-team', 'speridlabs']

describe('mlx model icon', () => {
  it('shows the maker of every model the engine runs', () => {
    const plain = [...Object.keys(IMAGE_PRESETS), ...Object.keys(VIDEO_PRESETS)]
      .filter((base) => {
        return iconOfBase(base) === 'mlx'
      })
      .map((base) => {
        return base.split('/')[0]
      })

    expect([...new Set(plain)].toSorted()).toEqual(PLAIN)
  })

  it('knows the owner in any case, and stays plain without one', () => {
    expect(iconOfBase('Lightricks/LTX-2.5')).toBe('lightricks')
    expect(iconOfBase('Tongyi-MAI/Z-Image-Turbo')).toBe('alibaba')
    expect(iconOfBase(null)).toBe('mlx')
  })
})
