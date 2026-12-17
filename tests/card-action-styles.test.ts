import { describe, expect, it } from 'vitest'

import {
  ACTIVE_BUTTON_CLASSES,
  ROUND_BUTTON_CLASSES,
} from '@/features/history/actions/card-action-styles'

describe('card action styles', () => {
  it('sizes the round button from the card, 24 px without a card size', () => {
    expect(ROUND_BUTTON_CLASSES).toContain('size-[var(--card-action-size,1.5rem)]')
    expect(ROUND_BUTTON_CLASSES).not.toContain('size-6')
    expect(ROUND_BUTTON_CLASSES).not.toContain('size-9')
  })

  it('keeps the round button background and tints on hover', () => {
    expect(ROUND_BUTTON_CLASSES).toContain('text-fg')
    expect(ROUND_BUTTON_CLASSES).toContain('hover:[--glass-control-tint:var(--color-hover-strong)]')
    expect(ROUND_BUTTON_CLASSES).not.toContain('hover:brightness')
    expect(ROUND_BUTTON_CLASSES).not.toContain('hover:bg-hover-strong')
  })

  it('keeps the liked button active fill', () => {
    expect(ACTIVE_BUTTON_CLASSES).toContain('text-favorite')
  })
})
