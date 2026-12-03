// @ts-check
import { clampByte } from '../onnx/image-bytes.mjs'

const WHITE = { x: 0.95047, y: 1, z: 1.08883 }

/**
 * @typedef {object} RgbaImage
 * @property {number} width
 * @property {number} height
 * @property {Uint8ClampedArray} data
 */

/**
 * @typedef {object} LabImage
 * @property {number} width
 * @property {number} height
 * @property {Uint8ClampedArray} data
 */

/**
 * @param {number} channel
 * @returns {number}
 */
function linearize(channel) {
  const value = channel / 255

  if (value <= 0.04045) {
    return (value / 12.92) * 100
  }

  return ((value + 0.055) / 1.055) ** 2.4 * 100
}

/**
 * @param {number} t
 * @returns {number}
 */
function labF(t) {
  const delta = 6 / 29
  const cube = delta ** 3

  if (t > cube) {
    return Math.cbrt(t)
  }

  return t / (3 * delta * delta) + 4 / 29
}

/**
 * @param {RgbaImage} image
 * @returns {LabImage}
 */
export function rgbaToLab(image) {
  const data = new Uint8ClampedArray(image.width * image.height * 3)

  for (let index = 0; index < image.width * image.height; index += 1) {
    const source = index * 4
    const r = linearize(image.data[source] ?? 0)
    const g = linearize(image.data[source + 1] ?? 0)
    const b = linearize(image.data[source + 2] ?? 0)
    const xyz = {
      x: r * 0.4124564 + g * 0.3575761 + b * 0.1804375,
      y: r * 0.2126729 + g * 0.7151522 + b * 0.072175,
      z: r * 0.0193339 + g * 0.119192 + b * 0.9503041,
    }
    const fx = labF(xyz.x / WHITE.x)
    const fy = labF(xyz.y / WHITE.y)
    const fz = labF(xyz.z / WHITE.z)
    const target = index * 3

    data[target] = clampByte(((116 * fy - 16) / 100) * 255)
    data[target + 1] = clampByte(500 * (fx - fy) + 128)
    data[target + 2] = clampByte(200 * (fy - fz) + 128)
  }

  return { width: image.width, height: image.height, data }
}

/**
 * @param {number} t
 * @returns {number}
 */
function inverseF(t) {
  const delta = 6 / 29

  if (t > delta) {
    return t ** 3
  }

  return 3 * delta * delta * (t - 4 / 29)
}

/**
 * @param {number} value
 * @returns {number}
 */
function delinearize(value) {
  const channel = value / 100

  if (channel <= 0.0031308) {
    return clampByte(channel * 12.92 * 255)
  }

  return clampByte((1.055 * channel ** (1 / 2.4) - 0.055) * 255)
}

/**
 * @param {LabImage} image
 * @returns {RgbaImage}
 */
export function labToRgba(image) {
  const data = new Uint8ClampedArray(image.width * image.height * 4)

  for (let index = 0; index < image.width * image.height; index += 1) {
    const source = index * 3
    const fy = (((image.data[source] ?? 0) / 255) * 100 + 16) / 116
    const fx = fy + ((image.data[source + 1] ?? 0) - 128) / 500
    const fz = fy - ((image.data[source + 2] ?? 0) - 128) / 200
    const xyz = {
      x: WHITE.x * inverseF(fx),
      y: WHITE.y * inverseF(fy),
      z: WHITE.z * inverseF(fz),
    }
    const target = index * 4

    data[target] = delinearize(xyz.x * 3.2404542 - xyz.y * 1.5371385 - xyz.z * 0.4985314)
    data[target + 1] = delinearize(-xyz.x * 0.969266 + xyz.y * 1.8760108 + xyz.z * 0.041556)
    data[target + 2] = delinearize(xyz.x * 0.0556434 - xyz.y * 0.2040259 + xyz.z * 1.0572252)
    data[target + 3] = 255
  }

  return { width: image.width, height: image.height, data }
}

/**
 * @param {{ width: number, height: number, l: Uint8Array | Uint8ClampedArray, ab: Uint8Array | Uint8ClampedArray }} params
 * @returns {LabImage}
 */
export function joinLab(params) {
  const { width, height, l, ab } = params
  const data = new Uint8ClampedArray(width * height * 3)

  for (let index = 0; index < width * height; index += 1) {
    data[index * 3] = l[index] ?? 0
    data[index * 3 + 1] = ab[index * 2] ?? 128
    data[index * 3 + 2] = ab[index * 2 + 1] ?? 128
  }

  return { width, height, data }
}
