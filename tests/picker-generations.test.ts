import { describe, expect, it } from 'vitest'

import { pickerGenerations } from '@/features/media-picker/picker/store'

describe('picker generations', () => {
  it('derives the history tabs from the requested kinds', () => {
    expect(pickerGenerations({ kinds: ['image'] })).toBe('image')
    expect(pickerGenerations({ kinds: ['video'] })).toBe('video')
    expect(pickerGenerations({ kinds: ['image', 'video'] })).toBe('both')
    expect(pickerGenerations({ kinds: ['audio'] })).toBe('both')
  })

  it('keeps an explicit mode', () => {
    expect(pickerGenerations({ kinds: ['video'], generations: 'both' })).toBe('both')
  })
})
