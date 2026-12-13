import { BLUR_PREVIEW_MAX_SIDE_PX } from '@/core/constants'

const BLUR_PREVIEW_BAR_GAP_PX = 12

export interface PreviewRect {
  left: number
  top: number
  width: number
  height: number
}

interface PreviewRectParams {
  barLeft: number
  barTop: number
  barWidth: number
  freeTop: number
}

/**
 * Preview box spanning the bar width, 12 px above the bar and down from the feed top.
 */
export function previewRectOf(params: PreviewRectParams): PreviewRect {
  const { barLeft, barTop, barWidth, freeTop } = params
  const top = Math.round(freeTop)
  const bottom = Math.round(barTop) - BLUR_PREVIEW_BAR_GAP_PX

  return {
    left: Math.round(barLeft),
    top,
    width: Math.round(barWidth),
    height: Math.max(1, bottom - top),
  }
}

/**
 * Render side in device pixels for the preview request, capped at 1024.
 */
export function previewMaxSideOf(rect: PreviewRect, devicePixelRatio: number): number {
  const longSide = Math.max(rect.width, rect.height) * devicePixelRatio

  return Math.min(BLUR_PREVIEW_MAX_SIDE_PX, Math.max(1, Math.round(longSide)))
}
