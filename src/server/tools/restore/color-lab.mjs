// @ts-check
import { clampByte } from '../onnx/image-bytes.mjs'
import { resizeRaw } from '../onnx/image-decode.mjs'

/**
 * D65 reference white in the 0..100 XYZ scale linearize returns.
 */
const WHITE = { x: 95.047, y: 100, z: 108.883 }

/**
 * DDColor returns ab in Lab units, about -128 to 127, per the
 * edgetools/ddcolor export at 4755ae9. A stored byte is value + 128,
 * the same offset rgbaToLab and labToRgba already use.
 */
const LAB_AB_OFFSET = 128

/**
 * Decodes one raw ab value to the byte joinLab expects.
 * @param {number} raw
 * @returns {number}
 */
export function abByte(raw) {
  return clampByte(raw + LAB_AB_OFFSET)
}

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
 * L plane of one image in Lab units.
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
 * Repeats the L plane into the RGB buffer the model reads as grey.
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
function labToRgba(image) {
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

/**
 * Resizes the two ab planes on their own. sharp reads a 2-channel raw
 * buffer as grey plus alpha, so b would be premultiplied and ring.
 * @param {{ data: Uint8Array | Uint8ClampedArray, width: number, height: number, outWidth: number, outHeight: number }} params
 * @returns {Promise<Uint8Array>}
 */
export async function resizeAb(params) {
  const { data, width, height, outWidth, outHeight } = params
  const plane = width * height
  const [a, b] = await Promise.all([
    resizeRaw(data.subarray(0, plane), width, height, 1, outWidth, outHeight, 'linear'),
    resizeRaw(data.subarray(plane, plane * 2), width, height, 1, outWidth, outHeight, 'linear'),
  ])
  const outPlane = outWidth * outHeight
  const out = new Uint8Array(outPlane * 2)
  // sharp returns three channels for a one channel raw input, so step by plane.
  const aStride = a.data.length / outPlane
  const bStride = b.data.length / outPlane

  for (let index = 0; index < outPlane; index += 1) {
    out[index] = a.data[index * aStride] ?? 128
    out[outPlane + index] = b.data[index * bStride] ?? 128
  }

  return out
}

/**
 * Joins the source L with a predicted ab plane resized to the source size.
 * The source Lab L byte is preserved. Recomputed luma may drift, mean dL 1.20
 * and mean L 1.65 percent in the engines smoke, when strong chroma clips.
 * @param {{ width: number, height: number, l: Uint8Array | Uint8ClampedArray, ab: { width: number, height: number, data: Uint8Array | Uint8ClampedArray } }} params
 * @returns {Promise<LabImage>}
 */
export async function colorizeFromAb(params) {
  const { width, height, l, ab } = params
  const resized = await resizeAb({
    data: ab.data,
    width: ab.width,
    height: ab.height,
    outWidth: width,
    outHeight: height,
  })

  return labToRgba(joinLab({ width, height, l, ab: resized }))
}

/**
 * Runs the color model over the source L and joins the predicted chroma.
 * @param {{ image: RgbaImage, modelSide: number }} params
 * @param {(gray: { width: number, height: number, data: Uint8ClampedArray }) => Promise<{ width: number, height: number, data: Uint8Array | Uint8ClampedArray }>} predict
 * @returns {Promise<RgbaImage>}
 */
export async function colorizeRgba(params, predict) {
  const { image, modelSide } = params
  const l = lChannel(image)
  const gray = await resizeRaw(grayRgb(l), image.width, image.height, 3, modelSide, modelSide)
  const predicted = await predict(gray)

  return colorizeFromAb({ width: image.width, height: image.height, l, ab: predicted })
}
