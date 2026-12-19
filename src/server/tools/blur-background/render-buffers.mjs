// @ts-check
import sharp from '../onnx/sharp-engine.mjs'

/**
 * @param {number} value
 * @returns {number}
 */
function clampByte(value) {
  return Math.max(0, Math.min(255, Math.round(value)))
}

/**
 * @param {Buffer} data
 * @param {number} width
 * @param {number} height
 * @param {1 | 3} channels
 * @param {number} sigma
 * @returns {Promise<Buffer>}
 */
export async function blurBuffer(data, width, height, channels, sigma) {
  if (sigma < 0.3) {
    return Buffer.from(data)
  }

  const pipeline = sharp(data, { raw: { width, height, channels } }).blur(sigma)

  if (channels === 1) {
    return pipeline.toColourspace('b-w').raw().toBuffer()
  }

  return pipeline.raw().toBuffer()
}

/**
 * @param {readonly Buffer[]} copies
 * @param {Buffer} fallback
 * @param {number} index
 * @param {number} position
 * @returns {[number, number, number]}
 */
export function mixCopyAt(copies, fallback, index, position) {
  const last = Math.max(0, copies.length - 1)
  const lower = Math.min(last, Math.floor(position))
  const upper = Math.min(last, lower + 1)
  const frac = position - lower
  const lowerCopy = copies[lower] ?? fallback
  const upperCopy = copies[upper] ?? fallback

  /**
   * @param {number} channel
   */
  const mix = (channel) => {
    return clampByte(
      (lowerCopy[index * 3 + channel] ?? 0) * (1 - frac) +
        (upperCopy[index * 3 + channel] ?? 0) * frac,
    )
  }

  return [mix(0), mix(1), mix(2)]
}

/**
 * @param {number} lower
 * @param {number} upper
 * @param {number} frac
 * @returns {number}
 */
function mixComponent(lower, upper, frac) {
  return clampByte(lower * (1 - frac) + upper * frac)
}

/**
 * @param {Buffer} image
 * @param {number} width
 * @param {number} height
 * @returns {Buffer}
 */
export function rgbOf(image, width, height) {
  const out = Buffer.alloc(width * height * 3)

  for (let index = 0; index < width * height; index += 1) {
    out[index * 3] = image[index * 4] ?? 0
    out[index * 3 + 1] = image[index * 4 + 1] ?? 0
    out[index * 3 + 2] = image[index * 4 + 2] ?? 0
  }

  return out
}

/**
 * @param {Buffer} rgb
 * @param {Float32Array} feather
 * @param {number} count
 * @returns {{ premul: Buffer, weight: Buffer }}
 */
function backgroundOf(rgb, feather, count) {
  const premul = Buffer.alloc(count * 3)
  const weight = Buffer.alloc(count)

  for (let index = 0; index < count; index += 1) {
    const keep = 1 - (feather[index] ?? 0)

    premul[index * 3] = clampByte((rgb[index * 3] ?? 0) * keep)
    premul[index * 3 + 1] = clampByte((rgb[index * 3 + 1] ?? 0) * keep)
    premul[index * 3 + 2] = clampByte((rgb[index * 3 + 2] ?? 0) * keep)
    weight[index] = clampByte(255 * keep)
  }

  return { premul, weight }
}

/**
 * @param {{ premul: Buffer, weight: Buffer }} background
 * @param {number} width
 * @param {number} height
 * @param {number} sigma
 * @param {number} count
 * @returns {Promise<Buffer>}
 */
async function normalizedLayer(background, width, height, sigma, count) {
  const [premul, weight] = await Promise.all([
    blurBuffer(background.premul, width, height, 3, sigma),
    blurBuffer(background.weight, width, height, 1, sigma),
  ])
  const out = Buffer.alloc(count * 3)

  for (let index = 0; index < count; index += 1) {
    const cover = weight[index] ?? 0

    if (cover === 0) {
      continue
    }

    for (const channel of [0, 1, 2]) {
      out[index * 3 + channel] = clampByte(((premul[index * 3 + channel] ?? 0) * 255) / cover)
    }
  }

  return out
}

/**
 * @param {Buffer} source
 * @param {Buffer} rgb
 * @param {number} width
 * @param {number} height
 * @param {number} copies
 * @param {number} maxRadius
 * @param {Float32Array} feather
 * @param {Float32Array} radii
 * @returns {Promise<Buffer>}
 */
export async function portraitPixels(
  source,
  rgb,
  width,
  height,
  copies,
  maxRadius,
  feather,
  radii,
) {
  const count = width * height
  const background = backgroundOf(rgb, feather, count)
  const layers = await Promise.all(
    Array.from({ length: copies }, (_, k) => {
      const radius = (maxRadius * k) / (copies - 1)

      return normalizedLayer(background, width, height, radius / 2, count)
    }),
  )
  const out = Buffer.alloc(count * 4)

  for (let index = 0; index < count; index += 1) {
    const weight = 1 - (feather[index] ?? 0)
    const position = ((radii[index] ?? 0) / maxRadius) * (copies - 1)
    const pixel = mixCopyAt(layers, rgb, index, position)

    out[index * 4] = mixComponent(rgb[index * 3] ?? 0, pixel[0], weight)
    out[index * 4 + 1] = mixComponent(rgb[index * 3 + 1] ?? 0, pixel[1], weight)
    out[index * 4 + 2] = mixComponent(rgb[index * 3 + 2] ?? 0, pixel[2], weight)
    out[index * 4 + 3] = source[index * 4 + 3] ?? 255
  }

  return out
}
