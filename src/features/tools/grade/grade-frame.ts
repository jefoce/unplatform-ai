'use client'

import { isNil } from 'lodash-es'

import { GRADE_PREVIEW_PX } from '@/core/grade/preview'
import type { PixelSize } from '@/core/media/geometry'

/**
 * One frame at every preview size.
 */
export type FramePictures = Record<keyof typeof GRADE_PREVIEW_PX, ImageData>

interface DrawParams {
  source: CanvasImageSource
  size: PixelSize
  shortSide: number
}

/**
 * Pixels of a picture or video frame, scaled down so its short side fits.
 */
export function drawFrame(params: DrawParams): ImageData {
  const { source, size, shortSide } = params
  const scale = Math.min(1, shortSide / Math.min(size.width, size.height))
  const width = Math.max(1, Math.round(size.width * scale))
  const height = Math.max(1, Math.round(size.height * scale))
  const canvas = document.createElement('canvas')

  canvas.width = width
  canvas.height = height

  const context = canvas.getContext('2d', { willReadFrequently: true })

  if (isNil(context)) {
    throw new Error('This picture could not be read')
  }

  context.imageSmoothingQuality = 'high'
  context.drawImage(source, 0, 0, width, height)

  return context.getImageData(0, 0, width, height)
}

export function framePicturesOf(source: CanvasImageSource, size: PixelSize): FramePictures {
  return {
    drag: drawFrame({ source, size, shortSide: GRADE_PREVIEW_PX.drag }),
    slow: drawFrame({ source, size, shortSide: GRADE_PREVIEW_PX.slow }),
    sharp: drawFrame({ source, size, shortSide: GRADE_PREVIEW_PX.sharp }),
    thumb: drawFrame({ source, size, shortSide: GRADE_PREVIEW_PX.thumb }),
  }
}

/**
 * Decoded picture behind an address of this app.
 */
export async function loadPicture(src: string): Promise<HTMLImageElement> {
  const image = new Image()

  image.src = src
  await image.decode()

  return image
}
