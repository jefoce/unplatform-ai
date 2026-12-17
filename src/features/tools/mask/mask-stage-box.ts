import { isNil } from 'lodash-es'

import type { PixelSize } from '@/core/media/geometry'

export interface StageBox {
  left: number
  top: number
  width: number
  height: number
}

export interface FitBoxParams {
  areaWidth: number
  areaHeight: number
  imageWidth: number
  imageHeight: number
}

/**
 * Keeps the fit gap equal to the stage padding.
 * Crossing fit then never moves the clip.
 */
const FIT_INSET_PX = 24

/**
 * Largest box with the image aspect that fits inside the stage area inset by the fit gap.
 */
export function fittedBox(params: FitBoxParams): StageBox | null {
  const { areaWidth, areaHeight, imageWidth, imageHeight } = params

  if (areaWidth <= 0 || areaHeight <= 0 || imageWidth <= 0 || imageHeight <= 0) {
    return null
  }

  const ratio = imageWidth / imageHeight
  const availableWidth = Math.max(0, areaWidth - FIT_INSET_PX * 2)
  const availableHeight = Math.max(0, areaHeight - FIT_INSET_PX * 2)
  const width = Math.min(availableWidth, availableHeight * ratio)
  const height = width / ratio

  return { left: (areaWidth - width) / 2, top: (areaHeight - height) / 2, width, height }
}

export interface StageDisplayScaleParams {
  imageWidth: number
  boxWidth: number
}

/**
 * Screen pixels per image pixel for the fitted stage.
 * Null until both the natural image width and the stage width are known.
 */
export function stageDisplayScale(params: StageDisplayScaleParams): number | null {
  const { imageWidth, boxWidth } = params

  if (!Number.isFinite(imageWidth) || imageWidth <= 0) {
    return null
  }

  if (!Number.isFinite(boxWidth) || boxWidth <= 0) {
    return null
  }

  const scale = boxWidth / imageWidth

  if (!Number.isFinite(scale) || scale <= 0) {
    return null
  }

  return scale
}

export interface ImagePoint {
  x: number
  y: number
}

interface ClientPoint {
  x: number
  y: number
}

export interface StageTransform {
  toFraction: (client: ClientPoint) => ImagePoint | null
  toImage: (client: ClientPoint, image: PixelSize) => ImagePoint | null
  toScreen: (point: ImagePoint, image: PixelSize) => ClientPoint | null
}

/**
 * One screen to image mapping for the mask stage.
 * The rect is the rendered image box, so zoom and pan are already applied.
 */
export function stageTransformOf(rect: StageBox): StageTransform {
  const isUsable =
    rect.width > 0 && rect.height > 0 && Number.isFinite(rect.left) && Number.isFinite(rect.top)

  const toFraction = (client: ClientPoint): ImagePoint | null => {
    if (!isUsable) {
      return null
    }

    return {
      x: (client.x - rect.left) / rect.width,
      y: (client.y - rect.top) / rect.height,
    }
  }

  return {
    toFraction,
    toImage(client, image) {
      if (!Number.isFinite(image.width) || image.width <= 0) {
        return null
      }

      if (!Number.isFinite(image.height) || image.height <= 0) {
        return null
      }

      const fraction = toFraction(client)

      if (isNil(fraction)) {
        return null
      }

      return { x: fraction.x * image.width, y: fraction.y * image.height }
    },
    toScreen(point, image) {
      if (!isUsable || !Number.isFinite(image.width) || image.width <= 0) {
        return null
      }

      if (!Number.isFinite(image.height) || image.height <= 0) {
        return null
      }

      return {
        x: rect.left + (point.x / image.width) * rect.width,
        y: rect.top + (point.y / image.height) * rect.height,
      }
    },
  }
}

export interface PointerPixelParams {
  box: StageBox
  imageWidth: number
  imageHeight: number
  clientX: number
  clientY: number
}

/**
 * Image pixel under a client point, one mapping for brush, shapes and segment.
 * The floor picks the containing pixel, whose centre sits at x + 0.5, so a
 * stamp centred on the index is not biased half a pixel past the pointer.
 */
export function pointerPixel(params: PointerPixelParams): ImagePoint | null {
  const { box, imageWidth, imageHeight, clientX, clientY } = params

  const point = stageTransformOf(box).toImage(
    { x: clientX, y: clientY },
    { width: imageWidth, height: imageHeight },
  )

  if (isNil(point)) {
    return null
  }

  return { x: Math.floor(point.x), y: Math.floor(point.y) }
}
