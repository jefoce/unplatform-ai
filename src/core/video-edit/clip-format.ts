import { isNil, minBy } from 'lodash-es'

import type { PixelSize } from '../media/geometry'
import type { VideoEditFormat } from '../presets/video/edit'
import { joinWords } from '../text'

/**
 * How far the clip may be from an offered shape before the app refuses to squeeze it.
 */
const SHAPE_TOLERANCE = 0.02

/**
 * Frame rates read from a file are rounded, so 23.98 is not 24 but 24.001 is.
 */
const FPS_TOLERANCE = 0.005

function shapeOf(size: PixelSize): number {
  return size.width / size.height
}

function shapeDistance(size: PixelSize, target: PixelSize): number {
  return Math.abs(shapeOf(target) / shapeOf(size) - 1)
}

function evenPx(value: number): number {
  return Math.max(2, Math.round(value / 2) * 2)
}

function closestSize(size: PixelSize, sizes: readonly PixelSize[]): PixelSize | null {
  const closest = minBy(sizes, (candidate) => {
    return shapeDistance(size, candidate)
  })

  if (isNil(closest) || shapeDistance(size, closest) > SHAPE_TOLERANCE) {
    return null
  }

  return closest
}

function sizeWithin(size: PixelSize, max: PixelSize): PixelSize {
  const long = Math.max(size.width, size.height)
  const short = Math.min(size.width, size.height)
  const maxLong = Math.max(max.width, max.height)
  const maxShort = Math.min(max.width, max.height)
  const scale = Math.min(1, maxLong / long, maxShort / short)

  if (scale === 1) {
    return size
  }

  return { width: evenPx(size.width * scale), height: evenPx(size.height * scale) }
}

/**
 * Size a clip is sent at, or null when the model takes no clip of this shape.
 */
export function editClipSize(size: PixelSize, format: VideoEditFormat | null): PixelSize | null {
  if (isNil(format)) {
    return size
  }

  if (!isNil(format.sizes)) {
    return closestSize(size, format.sizes)
  }

  if (isNil(format.maxSize)) {
    return size
  }

  return sizeWithin(size, format.maxSize)
}

/**
 * Frame rate a clip is sent at.
 */
export function editClipFps(fps: number, format: VideoEditFormat): number {
  const isSame = Math.abs(fps - format.fps) <= FPS_TOLERANCE

  if (isSame || (!format.isExactFps && fps < format.fps)) {
    return fps
  }

  return format.fps
}

function greatestDivisor(left: number, right: number): number {
  if (right === 0) {
    return left
  }

  return greatestDivisor(right, left % right)
}

function shapeText(size: PixelSize): string {
  const divisor = greatestDivisor(size.width, size.height)
  const text = `${size.width / divisor}:${size.height / divisor}`

  // 1680 by 720 is sold as 21:9.
  if (text === '7:3') {
    return '21:9'
  }

  return text
}

/**
 * Why a clip's shape cannot be sent. The app never crops a clip on its own.
 */
export function editShapeReason(size: PixelSize, format: VideoEditFormat | null): string | null {
  if (isNil(format?.sizes) || !isNil(editClipSize(size, format))) {
    return null
  }

  return `This model edits ${joinWords(format.sizes.map(shapeText), 'or')} clips`
}

/**
 * Note under the clip when the app will send a converted copy.
 */
export function editFormatNote(size: PixelSize, format: VideoEditFormat | null): string | null {
  const target = editClipSize(size, format)

  if (isNil(format) || isNil(target)) {
    return null
  }

  const isResized = target.width !== size.width || target.height !== size.height
  const sizeText = `${target.width}×${target.height}`

  if (format.isExactFps) {
    return `Sent at ${format.fps} fps, ${sizeText}`
  }

  if (isResized) {
    return `Sent at ${sizeText}`
  }

  return null
}
