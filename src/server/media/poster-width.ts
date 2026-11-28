import 'server-only'

import { POSTER_WIDTHS, THUMB_WIDTH } from '@/core/constants'

const MAX_POSTER_WIDTH = Math.max(...POSTER_WIDTHS)

/**
 * Nearest POSTER_WIDTHS entry at or above the requested width.
 * Clients then share six cached widths instead of arbitrary ones.
 */
export function posterWidthFor(widthPx: number): number {
  let value = Math.round(widthPx)

  if (!Number.isFinite(value) || value <= 0) {
    value = THUMB_WIDTH
  }

  const matched = POSTER_WIDTHS.find((width) => {
    return width >= value
  })

  return matched ?? MAX_POSTER_WIDTH
}
