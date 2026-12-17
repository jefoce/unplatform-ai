import { describe, expect, it } from 'vitest'

import { cn } from '@/lib/cn'

describe('cn', () => {
  it('keeps a custom text size next to a text colour', () => {
    expect(cn('text-xxs text-fg-3')).toBe('text-xxs text-fg-3')
    expect(cn('text-3xs text-fg-3')).toBe('text-3xs text-fg-3')
  })

  it('still drops a later conflicting text size', () => {
    expect(cn('text-xs', 'text-xxs')).toBe('text-xxs')
  })
})
