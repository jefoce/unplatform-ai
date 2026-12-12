// @ts-check

/**
 * @typedef {object} RgbaBytes
 * @property {number} width
 * @property {number} height
 * @property {Uint8Array | Uint8ClampedArray} data
 */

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
 * @typedef {object} PixelFrame
 * @property {number} width
 * @property {number} height
 * @property {Uint8Array | Uint8ClampedArray | Float32Array} data
 */

/**
 * Copies the exact bytes of a three channel frame. A float frame keeps its
 * float bytes, so the worker must read it with the matching dtype.
 * @param {PixelFrame} image
 * @returns {ArrayBuffer}
 */
export function rgbBuffer(image) {
  return new Uint8Array(image.data.buffer, image.data.byteOffset, image.data.byteLength).slice()
    .buffer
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
