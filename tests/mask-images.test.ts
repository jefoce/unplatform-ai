import { describe, expect, it } from 'vitest'

import { maskImageCount } from '@/core/mask/images'

describe('mask image count', () => {
  it('counts the source, the guide and every ref for guide', () => {
    const result = maskImageCount({ transport: 'guide', refCount: 2, referenceMax: 4 })

    expect(result.count).toBe(4)
    expect(result.isAllowed).toBe(true)
    expect(result.reason).toBeNull()
  })

  it('counts the source and the refs for a native transport', () => {
    const result = maskImageCount({ transport: 'native-areas', refCount: 2, referenceMax: 3 })

    expect(result.count).toBe(3)
    expect(result.isAllowed).toBe(true)
  })

  it('blocks one image over the preset cap and says why', () => {
    const result = maskImageCount({ transport: 'guide', refCount: 3, referenceMax: 4 })

    expect(result.count).toBe(5)
    expect(result.isAllowed).toBe(false)
    expect(result.reason).toBe('The mask needs 5 image slots, the model allows 4.')
  })

  it('states the native reason without the guide', () => {
    const result = maskImageCount({ transport: 'native-union', refCount: 3, referenceMax: 3 })

    expect(result.reason).toBe('The mask needs 4 image slots, the model allows 3.')
  })
})
