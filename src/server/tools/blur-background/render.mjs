// @ts-check
import { isEmpty } from 'lodash-es'

import { blurBuffer, mixCopyAt, portraitPixels, rgbOf } from './render-buffers.mjs'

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
  if (isEmpty(data)) {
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
function blurRadii(depth, focus, maxRadius, subject) {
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
function featherMask(mask, width, height) {
  const horizontal = boxPass(mask, width, height, false)

  return boxPass(horizontal, width, height, true)
}

/**
 * @param {Float32Array} source
 * @param {Float32Array} out
 * @param {number} width
 * @param {number} line
 * @param {number} lineLength
 * @param {boolean} isVertical
 */
function boxLine(source, out, width, line, lineLength, isVertical) {
  const radius = SUBJECT_FEATHER_PX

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

  for (let line = 0; line < lineCount; line += 1) {
    boxLine(source, out, width, line, lineLength, isVertical)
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

  if (isEmpty(values)) {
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
