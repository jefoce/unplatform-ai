// @ts-check
import { unitByte } from '../onnx/image-bytes.mjs'

/**
 * @typedef {object} PixelBuffer
 * @property {number} width
 * @property {number} height
 * @property {number} channels
 * @property {Uint8ClampedArray} data
 */

/**
 * @param {Float32Array} data
 * @param {number} width
 * @param {number} height
 * @param {number} channels
 * @param {Uint8ClampedArray | null} alpha
 * @returns {Uint8ClampedArray}
 */
function composeNhwc(data, width, height, channels, alpha) {
  const plane = width * height
  const pixels = new Uint8ClampedArray(plane * channels)

  for (let index = 0; index < plane; index += 1) {
    const target = index * channels

    pixels[target] = unitByte(data[index * 3] ?? 0)
    pixels[target + 1] = unitByte(data[index * 3 + 1] ?? 0)
    pixels[target + 2] = unitByte(data[index * 3 + 2] ?? 0)

    if (channels === 4) {
      pixels[target + 3] = alpha?.[index] ?? 255
    }
  }

  return pixels
}

/**
 * @param {Float32Array} data
 * @param {number} width
 * @param {number} height
 * @param {number} channels
 * @param {Uint8ClampedArray | null} alpha
 * @returns {Uint8ClampedArray}
 */
function composeNchw(data, width, height, channels, alpha) {
  const plane = width * height
  const pixels = new Uint8ClampedArray(plane * channels)

  for (let index = 0; index < plane; index += 1) {
    const target = index * channels

    pixels[target] = unitByte(data[index] ?? 0)
    pixels[target + 1] = unitByte(data[plane + index] ?? 0)
    pixels[target + 2] = unitByte(data[plane * 2 + index] ?? 0)

    if (channels === 4) {
      pixels[target + 3] = alpha?.[index] ?? 255
    }
  }

  return pixels
}

/**
 * @param {Float32Array} data
 * @param {{ width: number, height: number, layout: 'nchw' | 'nhwc' }} shape
 * @param {number} channels
 * @param {Uint8ClampedArray | null} alpha
 * @returns {PixelBuffer}
 */
export function composeBuffer(data, shape, channels, alpha) {
  const pixels =
    shape.layout === 'nhwc'
      ? composeNhwc(data, shape.width, shape.height, channels, alpha)
      : composeNchw(data, shape.width, shape.height, channels, alpha)

  return { width: shape.width, height: shape.height, channels, data: pixels }
}
