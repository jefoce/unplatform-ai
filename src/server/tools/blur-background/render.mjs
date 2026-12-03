// @ts-check
import sharp from 'sharp'

/**
 * @typedef {object} DepthMap
 * @property {Float32Array} data
 * @property {number} width
 * @property {number} height
 */

const BLUR_COPIES = 6
const BLUR_RADIUS_FRACTION = 0.02
const DEPTH_FOCUS_PERCENTILE = 0.9
const DEPTH_FALLOFF = 0.35
const SUBJECT_FEATHER_PX = 2
const MAX_ALPHA = 160
const GLOW_RADIUS = 2
const GLOW_SPAN = GLOW_RADIUS * 2 + 1

/**
 * @param {number} value
 * @returns {number}
 */
export function clampByte(value) {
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

  /** @param {number} channel */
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
export function mixComponent(lower, upper, frac) {
  return clampByte(lower * (1 - frac) + upper * frac)
}

/**
 * @param {Float32Array} data
 * @returns {Float32Array}
 */
export function normalizeDepth(data) {
  const out = new Float32Array(data.length)
  let min = Infinity
  let max = -Infinity

  for (const value of data) {
    if (!Number.isFinite(value)) {
      continue
    }

    min = Math.min(min, value)
    max = Math.max(max, value)
  }

  if (min === Infinity || max === min) {
    return out
  }

  const scale = 1 / (max - min)

  for (const [index, value] of data.entries()) {
    out[index] = Number.isFinite(value) ? (value - min) * scale : 0
  }

  return out
}

/**
 * @param {Float32Array} data
 * @param {string} mode
 * @returns {Float32Array}
 */
export function orientDepth(data, mode) {
  if (mode === 'inverse') {
    return data
  }

  const out = new Float32Array(data.length)

  for (const [index, value] of data.entries()) {
    out[index] = 1 - value
  }

  return out
}

/**
 * @param {Float32Array} data
 * @returns {number}
 */
function focusDepth(data) {
  if (data.length === 0) {
    return 0
  }

  const sorted = Float32Array.from(data)

  sorted.sort()

  const index = Math.min(
    sorted.length - 1,
    Math.floor(DEPTH_FOCUS_PERCENTILE * (sorted.length - 1)),
  )

  return sorted[index] ?? 0
}

/**
 * @param {DepthMap} depth
 * @param {number} width
 * @param {number} height
 * @returns {Float32Array}
 */
function resampleDepth(depth, width, height) {
  const out = new Float32Array(width * height)
  /** @param {number} px @param {number} py @returns {number} */
  const value = (px, py) => {
    const cx = Math.min(depth.width - 1, Math.max(0, px))
    const cy = Math.min(depth.height - 1, Math.max(0, py))

    return depth.data[cy * depth.width + cx] ?? 0
  }

  for (let y = 0; y < height; y += 1) {
    const sy = ((y + 0.5) * depth.height) / height - 0.5
    const y0 = Math.floor(sy)
    const fy = sy - y0

    for (let x = 0; x < width; x += 1) {
      const sx = ((x + 0.5) * depth.width) / width - 0.5
      const x0 = Math.floor(sx)
      const fx = sx - x0
      const top = value(x0, y0) * (1 - fx) + value(x0 + 1, y0) * fx
      const bottom = value(x0, y0 + 1) * (1 - fx) + value(x0 + 1, y0 + 1) * fx

      out[y * width + x] = top * (1 - fy) + bottom * fy
    }
  }

  return out
}

/**
 * @param {number} strength
 * @param {number} longSide
 * @returns {number}
 */
function maxBlurRadius(strength, longSide) {
  return (strength / 100) * BLUR_RADIUS_FRACTION * longSide
}

/**
 * @param {number} edge0
 * @param {number} edge1
 * @param {number} value
 * @returns {number}
 */
function smoothstep(edge0, edge1, value) {
  const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)))

  return t * t * (3 - 2 * t)
}

/**
 * @param {Float32Array} depth
 * @param {number} focus
 * @param {number} maxRadius
 * @param {Float32Array} [subject]
 * @returns {Float32Array}
 */
export function blurRadii(depth, focus, maxRadius, subject) {
  const focusAt = Math.fround(focus)
  const out = new Float32Array(depth.length)

  for (const [index, value] of depth.entries()) {
    const step = smoothstep(0, DEPTH_FALLOFF, Math.abs(value - focusAt))
    const background = 1 - (subject?.[index] ?? 0)

    out[index] = maxRadius * step * background
  }

  return out
}

/**
 * @param {Float32Array} mask
 * @param {number} width
 * @param {number} height
 * @returns {Float32Array}
 */
export function featherMask(mask, width, height) {
  const horizontal = boxPass(mask, width, height, false)

  return boxPass(horizontal, width, height, true)
}

/**
 * @param {Float32Array} source
 * @param {number} width
 * @param {number} height
 * @param {boolean} isVertical
 * @returns {Float32Array}
 */
function boxPass(source, width, height, isVertical) {
  const out = new Float32Array(source.length)
  const lineCount = isVertical ? width : height
  const lineLength = isVertical ? height : width
  const radius = SUBJECT_FEATHER_PX

  for (let line = 0; line < lineCount; line += 1) {
    for (let step = 0; step < lineLength; step += 1) {
      const start = Math.max(0, step - radius)
      const end = Math.min(lineLength - 1, step + radius)
      let sum = 0
      let count = 0

      for (let at = start; at <= end; at += 1) {
        const value = isVertical ? source[at * width + line] : source[line * width + at]

        sum += value ?? 0
        count += 1
      }

      const index = isVertical ? step * width + line : line * width + step

      out[index] = count === 0 ? 0 : sum / count
    }
  }

  return out
}

/**
 * @param {Float32Array} depth
 * @param {Float32Array} subject
 * @returns {number}
 */
function subjectFocusDepth(depth, subject) {
  const values = []

  for (const [index, value] of depth.entries()) {
    if ((subject[index] ?? 0) >= 0.5) {
      values.push(value)
    }
  }

  if (values.length === 0) {
    return 0
  }

  values.sort((left, right) => {
    return left - right
  })

  return values[Math.floor((values.length - 1) / 2)] ?? 0
}

/**
 * @param {number | undefined} focus
 * @param {number} fallback
 * @returns {number}
 */
function focusValue(focus, fallback) {
  if (focus === undefined) {
    return fallback
  }

  return 1 - focus / 100
}

/**
 * @param {Buffer} image
 * @param {number} width
 * @param {number} height
 * @returns {Buffer}
 */
function rgbOf(image, width, height) {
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
async function portraitPixels(source, rgb, width, height, copies, maxRadius, feather, radii) {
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

/**
 * @param {{ data: Buffer, width: number, height: number }} image
 * @param {DepthMap} depth
 * @param {number} strength
 * @param {DepthMap} [subject]
 * @param {number} [focus]
 * @returns {Promise<Buffer>}
 */
export async function blurPixels(image, depth, strength, subject, focus) {
  const { width, height } = image
  const longSide = Math.max(width, height)
  const maxRadius = maxBlurRadius(strength, longSide)

  if (strength === 0 || maxRadius === 0) {
    return Buffer.from(image.data)
  }

  const rgb = rgbOf(image.data, width, height)
  const fullDepth = resampleDepth(depth, width, height)

  if (subject !== undefined) {
    const fullSubject = resampleDepth(subject, width, height)
    const feather = featherMask(fullSubject, width, height)
    const focusAt = focusValue(focus, subjectFocusDepth(fullDepth, fullSubject))
    const radii = blurRadii(fullDepth, focusAt, maxRadius, feather)

    return portraitPixels(image.data, rgb, width, height, BLUR_COPIES, maxRadius, feather, radii)
  }

  const copies = await Promise.all(
    Array.from({ length: BLUR_COPIES }, (_, k) => {
      const radius = (maxRadius * k) / (BLUR_COPIES - 1)

      return blurBuffer(rgb, width, height, 3, radius / 2)
    }),
  )
  const focusAt = focusValue(focus, focusDepth(fullDepth))
  const radii = blurRadii(fullDepth, focusAt, maxRadius)
  const out = Buffer.alloc(width * height * 4)

  for (let index = 0; index < width * height; index += 1) {
    const position = ((radii[index] ?? 0) / maxRadius) * (BLUR_COPIES - 1)
    const pixel = mixCopyAt(copies, rgb, index, position)

    out[index * 4] = pixel[0]
    out[index * 4 + 1] = pixel[1]
    out[index * 4 + 2] = pixel[2]
    out[index * 4 + 3] = image.data[index * 4 + 3] ?? 255
  }

  return out
}

/**
 * @param {Uint8Array} band
 * @param {number} width
 * @param {number} height
 * @returns {Uint8Array}
 */
export function bandGlowAlpha(band, width, height) {
  const edge = new Float32Array(width * height)

  for (let index = 0; index < edge.length; index += 1) {
    if (band[index] === 0) {
      continue
    }

    const x = index % width
    const y = (index - x) / width
    const isBorder = x === 0 || y === 0 || x === width - 1 || y === height - 1
    const isEdge =
      isBorder ||
      band[index - 1] === 0 ||
      band[index + 1] === 0 ||
      band[index - width] === 0 ||
      band[index + width] === 0

    if (isEdge) {
      edge[index] = 1
    }
  }

  const horizontal = new Float32Array(edge.length)

  for (let row = 0; row < height; row += 1) {
    const base = row * width
    let sum = 0

    for (let offset = 0; offset < GLOW_SPAN; offset += 1) {
      const x = offset - GLOW_RADIUS

      if (x >= 0 && x < width) {
        sum += edge[base + x] ?? 0
      }
    }

    for (let x = 0; x < width; x += 1) {
      horizontal[base + x] = sum / GLOW_SPAN

      const addX = x + GLOW_RADIUS + 1
      const removeX = x - GLOW_RADIUS

      if (addX < width) {
        sum += edge[base + addX] ?? 0
      }

      if (removeX >= 0) {
        sum -= edge[base + removeX] ?? 0
      }
    }
  }

  const glow = new Float32Array(edge.length)

  for (let column = 0; column < width; column += 1) {
    let sum = 0

    for (let offset = 0; offset < GLOW_SPAN; offset += 1) {
      const y = offset - GLOW_RADIUS

      if (y >= 0 && y < height) {
        sum += horizontal[y * width + column] ?? 0
      }
    }

    for (let y = 0; y < height; y += 1) {
      glow[y * width + column] = sum / GLOW_SPAN

      const addY = y + GLOW_RADIUS + 1
      const removeY = y - GLOW_RADIUS

      if (addY < height) {
        sum += horizontal[addY * width + column] ?? 0
      }

      if (removeY >= 0) {
        sum -= horizontal[removeY * width + column] ?? 0
      }
    }
  }

  let peak = 0

  for (const value of glow) {
    peak = Math.max(peak, value)
  }

  const alpha = new Uint8Array(glow.length)

  if (peak <= 0) {
    return alpha
  }

  for (let index = 0; index < alpha.length; index += 1) {
    alpha[index] = Math.round(((glow[index] ?? 0) / peak) * MAX_ALPHA)
  }

  return alpha
}

/**
 * @param {DepthMap} depth
 * @param {number} width
 * @param {number} height
 * @param {number} focus
 * @returns {Buffer}
 */
export function focusBandPixels(depth, width, height, focus) {
  const fullDepth = resampleDepth(depth, width, height)
  const band = new Uint8Array(width * height)

  for (let index = 0; index < width * height; index += 1) {
    if (Math.abs((fullDepth[index] ?? 0) - focus) <= DEPTH_FALLOFF) {
      band[index] = 1
    }
  }

  const glow = bandGlowAlpha(band, width, height)
  const out = Buffer.alloc(width * height * 4)

  for (let index = 0; index < width * height; index += 1) {
    const alpha = glow[index] ?? 0

    if (alpha === 0) {
      continue
    }

    out[index * 4] = 96
    out[index * 4 + 1] = 165
    out[index * 4 + 2] = 250
    out[index * 4 + 3] = alpha
  }

  return out
}
