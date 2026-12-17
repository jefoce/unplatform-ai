import 'server-only'

import type { PixelSize } from '@/core/media/geometry'

export interface ContentRect {
  width: number
  height: number
  left: number
  top: number
}

interface ContentRectParams {
  width: number
  height: number
  model: PixelSize
}

/**
 * Where the source sits inside the padded model square.
 */
export function contentRect(params: ContentRectParams): ContentRect {
  const { width, height, model } = params
  const scale = Math.min(model.width / width, model.height / height)
  const contentWidth = Math.max(1, Math.round(width * scale))
  const contentHeight = Math.max(1, Math.round(height * scale))

  return {
    width: contentWidth,
    height: contentHeight,
    left: Math.floor((model.width - contentWidth) / 2),
    top: Math.floor((model.height - contentHeight) / 2),
  }
}
