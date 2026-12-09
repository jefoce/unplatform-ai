// @ts-check
import { rgbaToLab } from './color-lab.mjs'

/**
 * @typedef {import('./face-geometry.mjs').RgbaImage} RgbaImage
 */

/**
 * @param {{ width: number, height: number, data: ArrayBuffer, epUsed?: string }} result
 * @returns {RgbaImage}
 */
export function toRgba(result) {
  const source = new Uint8Array(result.data)
  const data = new Uint8ClampedArray(result.width * result.height * 4)

  for (let index = 0; index < result.width * result.height; index += 1) {
    data[index * 4] = source[index * 3] ?? 0
    data[index * 4 + 1] = source[index * 3 + 1] ?? 0
    data[index * 4 + 2] = source[index * 3 + 2] ?? 0
    data[index * 4 + 3] = 255
  }

  return { width: result.width, height: result.height, data }
}

/**
 * @param {{ image: RgbaImage, rect: { x: number, y: number, width: number, height: number } }} params
 * @returns {RgbaImage}
 */
export function cropRgba(params) {
  const { image, rect } = params
  const data = new Uint8ClampedArray(rect.width * rect.height * 4)

  for (let y = 0; y < rect.height; y += 1) {
    const sourceStart = ((rect.y + y) * image.width + rect.x) * 4
    const targetStart = y * rect.width * 4

    data.set(image.data.subarray(sourceStart, sourceStart + rect.width * 4), targetStart)
  }

  return { width: rect.width, height: rect.height, data }
}

/**
 * @param {{ image: RgbaImage, rect: { x: number, y: number, width: number, height: number }, side: number }} params
 * @returns {RgbaImage}
 */
export function cropPadded(params) {
  const { image, rect, side } = params
  const data = new Uint8ClampedArray(side * side * 4)

  for (let y = 0; y < side; y += 1) {
    const sourceY = Math.min(rect.y + y, image.height - 1)

    for (let x = 0; x < side; x += 1) {
      const sourceX = Math.min(rect.x + x, image.width - 1)
      const source = (sourceY * image.width + sourceX) * 4
      const target = (y * side + x) * 4

      data[target] = image.data[source] ?? 0
      data[target + 1] = image.data[source + 1] ?? 0
      data[target + 2] = image.data[source + 2] ?? 0
      data[target + 3] = image.data[source + 3] ?? 255
    }
  }

  return { width: side, height: side, data }
}

/**
 * @param {RgbaImage} image
 * @returns {Uint8Array}
 */
export function lChannel(image) {
  const lab = rgbaToLab(image)
  const l = new Uint8Array(image.width * image.height)

  for (let index = 0; index < l.length; index += 1) {
    l[index] = lab.data[index * 3] ?? 0
  }

  return l
}

/**
 * @param {Uint8Array} l
 * @returns {Uint8Array}
 */
export function grayRgb(l) {
  const data = new Uint8Array(l.length * 3)

  for (const [index, element] of l.entries()) {
    const value = element ?? 0

    data[index * 3] = value
    data[index * 3 + 1] = value
    data[index * 3 + 2] = value
  }

  return data
}

/**
 * @param {{ data: Uint8Array, channels: number, levels: number }} params
 * @returns {boolean}
 */
export function isGrayThumbnail(params) {
  const { data, channels, levels } = params

  if (channels < 3 || data.length < channels) {
    return false
  }

  let total = 0
  let pixels = 0

  for (let index = 0; index + channels <= data.length; index += channels) {
    const red = data[index] ?? 0
    const green = data[index + 1] ?? 0
    const blue = data[index + 2] ?? 0

    total += (Math.abs(red - green) + Math.abs(green - blue) + Math.abs(red - blue)) / 3
    pixels += 1
  }

  return pixels > 0 && total / pixels < levels
}
