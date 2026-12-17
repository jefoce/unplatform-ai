import { describe, expect, it } from 'vitest'

import {
  ACTIVE_BUTTON_CLASSES,
  COMPACT_ROUND_BUTTON_CLASSES,
  ROUND_BUTTON_CLASSES,
} from '@/features/history/actions/card-action-styles'

describe('card action styles', () => {
  it('sizes the round button 36 px and the compact one 24 px', () => {
    expect(ROUND_BUTTON_CLASSES).toContain('size-9')
    expect(COMPACT_ROUND_BUTTON_CLASSES).toContain('size-6')
  })

  it('keeps the round button background and tints on hover', () => {
    expect(ROUND_BUTTON_CLASSES).toContain('text-fg')
    expect(ROUND_BUTTON_CLASSES).toContain('hover:[--glass-control-tint:var(--color-hover-strong)]')
    expect(ROUND_BUTTON_CLASSES).not.toContain('hover:brightness')
    expect(ROUND_BUTTON_CLASSES).not.toContain('hover:bg-hover-strong')
  })

  it('keeps the compact round button background and tints on hover', () => {
    expect(COMPACT_ROUND_BUTTON_CLASSES).toContain('text-fg')

    expect(COMPACT_ROUND_BUTTON_CLASSES).toContain(
      'hover:[--glass-control-tint:var(--color-hover-strong)]',
    )

    expect(COMPACT_ROUND_BUTTON_CLASSES).not.toContain('hover:brightness')
    expect(COMPACT_ROUND_BUTTON_CLASSES).not.toContain('hover:bg-hover-strong')
  })

  it('keeps the liked button active fill', () => {
    expect(ACTIVE_BUTTON_CLASSES).toContain('text-favorite')
  })
})
