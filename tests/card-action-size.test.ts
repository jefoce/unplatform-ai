import { describe, expect, it } from 'vitest'

import {
  CARD_ACTION_LARGE_PX,
  CARD_ACTION_MEDIUM_PX,
  CARD_ACTION_SMALL_PX,
  cardActionSizePx,
  cardActionSizeStyle,
} from '@/features/history/actions/card-action-size'

describe('card action size', () => {
  it('keeps compact cards small at any width', () => {
    expect(cardActionSizePx({ width: 600, isCompact: true })).toBe(CARD_ACTION_SMALL_PX)
  })

  it('steps up with the card width', () => {
    expect(cardActionSizePx({ width: 150, isCompact: false })).toBe(CARD_ACTION_SMALL_PX)
    expect(cardActionSizePx({ width: 199, isCompact: false })).toBe(CARD_ACTION_SMALL_PX)
    expect(cardActionSizePx({ width: 200, isCompact: false })).toBe(CARD_ACTION_MEDIUM_PX)
    expect(cardActionSizePx({ width: 319, isCompact: false })).toBe(CARD_ACTION_MEDIUM_PX)
    expect(cardActionSizePx({ width: 320, isCompact: false })).toBe(CARD_ACTION_LARGE_PX)
  })

  it('hands the size to the card as a CSS variable', () => {
    expect(cardActionSizeStyle(30)).toEqual({ '--card-action-size': '30px' })
  })
})
