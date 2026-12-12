import { isNil } from 'lodash-es'

import type { PixelSize } from '@/core/media/geometry'

export const BLUR_PREVIEW_LONG_SIDE_PX = 240

export interface PreviewBox {
  width: number
  height: number
}

/**
 * Preview box with the source aspect and the long side at 240 px.
 */
export function previewBoxOf(sourceSize: PixelSize | null): PreviewBox {
  if (isNil(sourceSize) || sourceSize.width <= 0 || sourceSize.height <= 0) {
    return {
      width: BLUR_PREVIEW_LONG_SIDE_PX,
      height: BLUR_PREVIEW_LONG_SIDE_PX,
    }
  }

  const ratio = sourceSize.width / sourceSize.height

  if (ratio >= 1) {
    return {
      width: BLUR_PREVIEW_LONG_SIDE_PX,
      height: Math.round(BLUR_PREVIEW_LONG_SIDE_PX / ratio),
    }
  }

  return {
    width: Math.round(BLUR_PREVIEW_LONG_SIDE_PX * ratio),
    height: BLUR_PREVIEW_LONG_SIDE_PX,
  }
}
