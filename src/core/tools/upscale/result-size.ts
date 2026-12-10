import { isNil, uniqBy } from 'lodash-es'

import { MAX_IMAGE_PIXELS, VIDEO_MAX_PIXELS } from '../../constants'
import type { PixelSize } from '../../media/geometry'
import type { UpscaleScale } from '../tiling/tile-plan'

export interface UpscaleResultSize {
  width: number
  height: number
  cappedFrom: PixelSize | null
}

type UpscaleMedia = 'image' | 'video'

interface UpscaleResultSizeParams {
  source: PixelSize
  scale: UpscaleScale
  maxPixels: number
}

/**
 * Pixel cap the server applies to one upscale output for the media kind.
 */
export function upscalePixelCap(media: UpscaleMedia): number {
  if (media === 'video') {
    return VIDEO_MAX_PIXELS
  }

  return MAX_IMAGE_PIXELS
}

/**
 * Size an upscale saves: source times scale, shrunk inside the pixel cap.
 * The server saves source * scale and refuses a source over the cap, so this
 * matches every run the menu can start.
 */
export function upscaleResultSize(params: UpscaleResultSizeParams): UpscaleResultSize {
  const { source, scale, maxPixels } = params
  const width = source.width * scale
  const height = source.height * scale
  const pixels = width * height

  if (pixels <= maxPixels) {
    return { width, height, cappedFrom: null }
  }

  const factor = Math.sqrt(maxPixels / pixels)

  return {
    width: Math.max(1, Math.round(width * factor)),
    height: Math.max(1, Math.round(height * factor)),
    cappedFrom: { width, height },
  }
}

/**
 * "Result W × H", naming the uncapped size when the cap shrank it.
 */
export function upscaleResultLabel(size: UpscaleResultSize): string {
  const label = `Result ${String(size.width)} × ${String(size.height)}`

  if (isNil(size.cappedFrom)) {
    return label
  }

  return `${label} (capped from ${String(size.cappedFrom.width)} × ${String(size.cappedFrom.height)})`
}

/**
 * One label for every selected size, or "Mixed sizes" when they differ.
 */
export function upscaleSummaryLabel(sizes: readonly UpscaleResultSize[]): string {
  const distinct = uniqBy(sizes, (size) => {
    return upscaleResultLabel(size)
  })

  if (distinct.length <= 1) {
    const [only] = distinct

    if (isNil(only)) {
      return 'Result size unknown'
    }

    return upscaleResultLabel(only)
  }

  return 'Mixed sizes'
}
