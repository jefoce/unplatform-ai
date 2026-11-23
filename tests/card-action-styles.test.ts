import { describe, expect, it } from 'vitest'

import {
  ACTIVE_BUTTON_CLASSES,
  COMPACT_ROUND_BUTTON_CLASSES,
  ROUND_BUTTON_CLASSES,
} from '@/features/history/actions/card-action-styles'

describe('card action styles', () => {
  it('keeps the round button background and brightens on hover', () => {
    expect(ROUND_BUTTON_CLASSES).toContain('text-fg')
    expect(ROUND_BUTTON_CLASSES).toContain('hover:brightness-125')
    expect(ROUND_BUTTON_CLASSES).not.toContain('hover:bg-hover-strong')
  })

  it('keeps the compact round button background and brightens on hover', () => {
    expect(COMPACT_ROUND_BUTTON_CLASSES).toContain('text-fg')
    expect(COMPACT_ROUND_BUTTON_CLASSES).toContain('hover:brightness-125')
    expect(COMPACT_ROUND_BUTTON_CLASSES).not.toContain('hover:bg-hover-strong')
  })

  it('keeps the liked button active fill', () => {
    expect(ACTIVE_BUTTON_CLASSES).toContain('text-favorite')
  })
})
