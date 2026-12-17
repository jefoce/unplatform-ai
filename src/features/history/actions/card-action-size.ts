import type { CSSProperties } from 'react'

/** Card width where the action buttons step up from small to medium. */
const CARD_ACTION_MEDIUM_MIN_WIDTH = 200

/** Card width where the action buttons reach the full size. */
const CARD_ACTION_LARGE_MIN_WIDTH = 320

export const CARD_ACTION_SMALL_PX = 24
export const CARD_ACTION_MEDIUM_PX = 30
export const CARD_ACTION_LARGE_PX = 36

interface CardActionSizeParams {
  width: number
  isCompact: boolean
}

/**
 * Action button size for one card: small on compact or narrow cards, larger on wide ones.
 */
export function cardActionSizePx(params: CardActionSizeParams): number {
  const { width, isCompact } = params

  if (isCompact || width < CARD_ACTION_MEDIUM_MIN_WIDTH) {
    return CARD_ACTION_SMALL_PX
  }

  if (width < CARD_ACTION_LARGE_MIN_WIDTH) {
    return CARD_ACTION_MEDIUM_PX
  }

  return CARD_ACTION_LARGE_PX
}

/**
 * Inline style that hands the size to every action button inside the card.
 */
export function cardActionSizeStyle(sizePx: number): CSSProperties {
  return { '--card-action-size': `${String(sizePx)}px` } as CSSProperties
}
