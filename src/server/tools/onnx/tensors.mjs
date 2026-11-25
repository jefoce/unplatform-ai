// @ts-check
import * as ort from 'onnxruntime-node'

/**
 * @typedef {object} RgbaBytes
 * @property {number} width
 * @property {number} height
 * @property {Uint8Array | Uint8ClampedArray} data
 */

/**
 * Float data becomes a float tensor, bytes become a uint8 tensor.
 * @param {Float32Array | Uint8Array} data
 * @param {readonly number[]} dims
 * @returns {import('onnxruntime-node').Tensor}
 */
export function toTensor(data, dims) {
  if (data instanceof Uint8Array) {
    return new ort.Tensor('uint8', data, dims)
  }

  return new ort.Tensor('float32', data, dims)
}

/**
 * Drops the alpha channel and keeps RGB in order.
 * @param {RgbaBytes} image
 * @returns {Uint8Array}
 */
export function rgbBytes(image) {
  const out = new Uint8Array(image.width * image.height * 3)

  for (let index = 0; index < image.width * image.height; index += 1) {
    out[index * 3] = image.data[index * 4] ?? 0
    out[index * 3 + 1] = image.data[index * 4 + 1] ?? 0
    out[index * 3 + 2] = image.data[index * 4 + 2] ?? 0
  }

  return out
}

/**
 * Rounds a 0..255 value into a byte.
 * @param {number} value
 * @returns {number}
 */
export function clampByte(value) {
  return Math.max(0, Math.min(255, Math.round(value)))
}

/**
 * Rounds a 0..1 value into a byte.
 * @param {number} value
 * @returns {number}
 */
export function unitByte(value) {
  return clampByte(value * 255)
}
