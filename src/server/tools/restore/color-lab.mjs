// @ts-check
import { clampByte } from '../onnx/image-bytes.mjs'

/**
 * D65 reference white in the 0..100 XYZ scale linearize returns.
 */
const WHITE = { x: 95.047, y: 100, z: 108.883 }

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
 * L stays a byte, ab keeps the model's Lab units until the final RGB step.
 * @typedef {object} LabFloatImage
 * @property {number} width
 * @property {number} height
 * @property {Float32Array} data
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
 * Neutral gray the model sees: the source luminance under a=b=0, the same
 * frame the reference path rebuilds from (L, 0, 0). It stays float so the
 * model input is not quantized before the tensor.
 * @param {RgbaImage} image
 * @returns {Float32Array}
 */
function neutralGray(image) {
  const data = new Float32Array(image.width * image.height * 3)

  for (let index = 0; index < image.width * image.height; index += 1) {
    const source = index * 4
    const r = linearize(image.data[source] ?? 0)
    const g = linearize(image.data[source + 1] ?? 0)
    const b = linearize(image.data[source + 2] ?? 0)
    const y = r * 0.2126729 + g * 0.7151522 + b * 0.072175
    const value = delinearizeUnit(y)
    const target = index * 3

    data[target] = value
    data[target + 1] = value
    data[target + 2] = value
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
function delinearizeUnit(value) {
  const channel = value / 100

  if (channel <= 0.0031308) {
    return channel * 12.92
  }

  return 1.055 * channel ** (1 / 2.4) - 0.055
}

/**
 * @param {number} value
 * @returns {number}
 */
function delinearize(value) {
  return clampByte(delinearizeUnit(value) * 255)
}

/**
 * @param {LabFloatImage} image
 * @returns {RgbaImage}
 */
function labToRgba(image) {
  const data = new Uint8ClampedArray(image.width * image.height * 4)

  for (let index = 0; index < image.width * image.height; index += 1) {
    const source = index * 3
    const fy = (((image.data[source] ?? 0) / 255) * 100 + 16) / 116
    const fx = fy + (image.data[source + 1] ?? 0) / 500
    const fz = fy - (image.data[source + 2] ?? 0) / 200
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
 * @param {{ width: number, height: number, l: Uint8Array | Uint8ClampedArray, ab: Float32Array }} params
 * @returns {LabFloatImage}
 */
export function joinLab(params) {
  const { width, height, l, ab } = params
  const data = new Float32Array(width * height * 3)

  for (let index = 0; index < width * height; index += 1) {
    data[index * 3] = l[index] ?? 0
    data[index * 3 + 1] = ab[index * 2] ?? 0
    data[index * 3 + 2] = ab[index * 2 + 1] ?? 0
  }

  return { width, height, data }
}

/**
 * Bilinear resize of one float plane, mapping pixel centers the same way
 * for both planes so neither borrows the other plane's dimensions.
 * @param {Float32Array} src
 * @param {number} width
 * @param {number} height
 * @param {number} outWidth
 * @param {number} outHeight
 * @returns {Float32Array}
 */
function resizePlane(src, width, height, outWidth, outHeight) {
  const out = new Float32Array(outWidth * outHeight)
  const scaleX = width / outWidth
  const scaleY = height / outHeight

  for (let y = 0; y < outHeight; y += 1) {
    const sourceY = Math.min(Math.max((y + 0.5) * scaleY - 0.5, 0), height - 1)
    const y0 = Math.floor(sourceY)
    const y1 = Math.min(y0 + 1, height - 1)
    const fy = sourceY - y0

    for (let x = 0; x < outWidth; x += 1) {
      const sourceX = Math.min(Math.max((x + 0.5) * scaleX - 0.5, 0), width - 1)
      const x0 = Math.floor(sourceX)
      const x1 = Math.min(x0 + 1, width - 1)
      const fx = sourceX - x0
      const top = (src[y0 * width + x0] ?? 0) * (1 - fx) + (src[y0 * width + x1] ?? 0) * fx
      const bottom = (src[y1 * width + x0] ?? 0) * (1 - fx) + (src[y1 * width + x1] ?? 0) * fx

      out[y * outWidth + x] = top * (1 - fy) + bottom * fy
    }
  }

  return out
}

/**
 * Resamples the neutral gray to the model side with the same bilinear
 * mapping the reference path uses. sharp resamples in bytes with its own
 * kernel and the chroma drifts from the reference at every edge.
 * @param {Float32Array} data
 * @param {number} width
 * @param {number} height
 * @param {number} outWidth
 * @param {number} outHeight
 * @returns {Float32Array}
 */
function resizeGray(data, width, height, outWidth, outHeight) {
  const plane = width * height
  const out = new Float32Array(outWidth * outHeight * 3)

  for (let channel = 0; channel < 3; channel += 1) {
    const source = new Float32Array(plane)

    for (let index = 0; index < plane; index += 1) {
      source[index] = data[index * 3 + channel] ?? 0
    }

    const resized = resizePlane(source, width, height, outWidth, outHeight)

    for (let index = 0; index < resized.length; index += 1) {
      out[index * 3 + channel] = resized[index] ?? 0
    }
  }

  return out
}

/**
 * Resizes the interleaved ab planes in float. Bytes would quantize and
 * clamp the model's negative chroma before the Lab to RGB step.
 * @param {{ data: Float32Array, width: number, height: number, outWidth: number, outHeight: number }} params
 * @returns {Float32Array}
 */
export function resizeAb(params) {
  const { data, width, height, outWidth, outHeight } = params
  const plane = width * height
  const a = new Float32Array(plane)
  const b = new Float32Array(plane)

  for (let index = 0; index < plane; index += 1) {
    a[index] = data[index * 2] ?? 0
    b[index] = data[index * 2 + 1] ?? 0
  }

  const resizedA = resizePlane(a, width, height, outWidth, outHeight)
  const resizedB = resizePlane(b, width, height, outWidth, outHeight)
  const out = new Float32Array(outWidth * outHeight * 2)

  for (let index = 0; index < outWidth * outHeight; index += 1) {
    out[index * 2] = resizedA[index] ?? 0
    out[index * 2 + 1] = resizedB[index] ?? 0
  }

  return out
}

/**
 * Row-to-row over column-to-column change of one plane. A horizontal
 * stripe artifact raises the row change while the columns stay put.
 * @param {ArrayLike<number>} data
 * @param {number} width
 * @param {number} height
 * @returns {number}
 */
export function stripeRatio(data, width, height) {
  if (width < 2 || height < 2) {
    return 1
  }

  let row = 0
  let column = 0

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const value = data[y * width + x] ?? 0

      if (x > 0) {
        column += Math.abs(value - (data[y * width + x - 1] ?? 0))
      }

      if (y > 0) {
        row += Math.abs(value - (data[(y - 1) * width + x] ?? 0))
      }
    }
  }

  if (column === 0) {
    return row === 0 ? 1 : Infinity
  }

  return row / column
}

/**
 * Joins the source L with a predicted ab plane resized to the source size.
 * The source Lab L byte is preserved. Recomputed luma may drift, mean dL 1.20
 * and mean L 1.65 percent in the engines smoke, when strong chroma clips.
 * @param {{ width: number, height: number, l: Uint8Array | Uint8ClampedArray, ab: { width: number, height: number, data: Float32Array } }} params
 * @returns {Promise<RgbaImage>}
 */
export async function colorizeFromAb(params) {
  const { width, height, l, ab } = params
  const resized = resizeAb({
    data: ab.data,
    width: ab.width,
    height: ab.height,
    outWidth: width,
    outHeight: height,
  })

  return labToRgba(joinLab({ width, height, l, ab: resized }))
}

/**
 * Runs the color model over the neutral gray the source L describes and
 * joins the predicted chroma.
 * @param {{ image: RgbaImage, modelSide: number }} params
 * @param {(gray: { width: number, height: number, data: Float32Array }) => Promise<{ width: number, height: number, data: Float32Array }>} predict
 * @returns {Promise<RgbaImage>}
 */
export async function colorizeRgba(params, predict) {
  const { image, modelSide } = params
  const l = lChannel(image)
  const gray = {
    width: modelSide,
    height: modelSide,
    data: resizeGray(neutralGray(image), image.width, image.height, modelSide, modelSide),
  }
  const predicted = await predict(gray)

  return colorizeFromAb({ width: image.width, height: image.height, l, ab: predicted })
}
