// @ts-check
import { clampUnit, fastDecode, fastEncode, lumaOf } from './color.mjs'
import { blurPlane, shrinkChannel, smallSize, stretchColumns, stretchRow } from './planes.mjs'

/**
 * @typedef {import('./settings.mjs').GradeSettings} GradeSettings
 * @typedef {{ width: number, height: number }} Size
 * @typedef {readonly [Float32Array, Float32Array, Float32Array]} Planes
 */

const GLOW_SHORT_SIDE = 270

/**
 * Blur radii as shares of the short side. The browser preview uses the same ones.
 * @public
 */
export const HALATION_SIGMA = 0.011
/** @public */
export const BLOOM_SIGMA = 0.035
/** @public */
export const SOFTEN_SIGMA = 0.003

/**
 * @param {number} edgeBlur
 * @returns {number}
 * @public
 */
export function edgeSigma(edgeBlur) {
  return 0.002 + 0.00007 * edgeBlur
}

const GLOW_CAP = 7
const SOFTEN_SHORT_SIDE = 400

/** Halation is a red glow, so green and blue get a small part of it. */
const HALATION_TINT = /** @type {const} */ ([1, 0.22, 0.04])

/**
 * Keeps the bright part of the small planes in linear light and returns its luma.
 * @param {Planes} planes
 * @returns {Float32Array}
 */
function keepBright(planes) {
  const [red, green, blue] = planes
  const luma = new Float32Array(red.length)

  for (let index = 0; index < luma.length; index += 1) {
    const r = red[index] ?? 0
    const g = green[index] ?? 0
    const b = blue[index] ?? 0
    // A warm lamp has little luma, so the brightest channel counts as well.
    const edge = clampUnit(((lumaOf(r, g, b) + Math.max(r, g, b)) / 2 - 0.62) / 0.33)
    const weight = edge * edge * (3 - 2 * edge)

    red[index] = fastDecode(r) * weight
    green[index] = fastDecode(g) * weight
    blue[index] = fastDecode(b) * weight
    luma[index] = Math.max(
      red[index] ?? 0,
      lumaOf(red[index] ?? 0, green[index] ?? 0, blue[index] ?? 0),
    )
  }

  return luma
}

/**
 * Adds halation, then screens bloom, on one channel of one row.
 * @param {Float32Array} graded
 * @param {number} start
 * @param {{ halation: Float32Array, halationGain: number, bloom: Float32Array, bloomGain: number }} light
 * @returns {void}
 */
function addLight(graded, start, light) {
  const { halation, halationGain, bloom, bloomGain } = light

  for (let x = 0, index = start; x < halation.length; x += 1, index += 3) {
    // A large white area holds far more light than a lamp, so its glow levels off.
    const near = halation[x] ?? 0
    const wide = bloom[x] ?? 0
    const glow = (near / (1 + GLOW_CAP * near)) * halationGain
    const screen = (wide / (1 + GLOW_CAP * wide)) * bloomGain

    if (glow + screen < 1e-5) {
      continue
    }

    const lit = Math.min(1, fastDecode(graded[index] ?? 0) + glow)

    graded[index] = fastEncode(1 - (1 - lit) * (1 - screen))
  }
}

/**
 * Halation and bloom from one small bright picture, so a look scales with the size.
 * @param {Float32Array} graded
 * @param {Size} size
 * @param {GradeSettings} settings
 * @returns {void}
 */
export function applyGlow(graded, size, settings) {
  const small = smallSize(size.width, size.height, GLOW_SHORT_SIDE)
  const short = Math.min(size.width, size.height) / small.factor

  /** @type {Planes} */
  const planes = [
    shrinkChannel(graded, 0, size, small),
    shrinkChannel(graded, 1, size, small),
    shrinkChannel(graded, 2, size, small),
  ]

  const bright = keepBright(planes)
  const stretch = { small, columns: stretchColumns(size.width, small) }
  const halation = new Float32Array(size.width)
  const bloom = new Float32Array(size.width)

  blurPlane(bright, small.width, HALATION_SIGMA * short)

  for (const plane of planes) {
    blurPlane(plane, small.width, BLOOM_SIGMA * short)
  }

  for (let y = 0; y < size.height; y += 1) {
    stretchRow(bright, stretch, y, halation)

    for (const channel of /** @type {const} */ ([0, 1, 2])) {
      stretchRow(planes[channel], stretch, y, bloom)
      addLight(graded, y * size.width * 3 + channel, {
        halation,
        halationGain: 0.02 * settings.halation * HALATION_TINT[channel],
        bloom,
        bloomGain: 0.014 * settings.bloom,
      })
    }
  }
}

/** Full blur in the corners from this slider value on. Above it the blur only gets wider. */
const EDGE_FULL = 40

/**
 * How much of the edge blur each column adds to the distance from the middle.
 * @param {number} width
 * @returns {Float32Array}
 */
function edgeColumns(width) {
  return Float32Array.from({ length: width }, (_, x) => {
    return (((x + 0.5) / width) * 2 - 1) ** 2 / 2
  })
}

/**
 * @param {Float32Array} graded
 * @param {number} start
 * @param {Float32Array} soft
 * @param {number} amount
 * @returns {void}
 */
function mixRow(graded, start, soft, amount) {
  for (let x = 0, index = start; x < soft.length; x += 1, index += 3) {
    const value = graded[index] ?? 0

    graded[index] = value + ((soft[x] ?? 0) - value) * amount
  }
}

/**
 * @param {Float32Array} graded
 * @param {number} start
 * @param {Float32Array} soft
 * @param {{ across: Float32Array, down: number, amount: number }} edge
 * @returns {void}
 */
function mixEdgeRow(graded, start, soft, edge) {
  const { across, down, amount } = edge

  for (let x = 0, index = start; x < soft.length; x += 1, index += 3) {
    const far = clampUnit(((across[x] ?? 0) + down - 0.12) / 0.6)
    const value = graded[index] ?? 0

    graded[index] = value + ((soft[x] ?? 0) - value) * amount * far * far * (3 - 2 * far)
  }
}

/**
 * Blurs a small copy of one channel and mixes it back in, row by row.
 * @param {Float32Array} plane
 * @param {{ size: Size, small: import('./planes.mjs').SmallSize, sigma: number }} blur
 * @param {(soft: Float32Array, y: number) => void} mix
 * @returns {void}
 */
function eachSoftRow(plane, blur, mix) {
  const { size, small, sigma } = blur
  const stretch = { small, columns: stretchColumns(size.width, small) }
  const soft = new Float32Array(size.width)

  blurPlane(plane, small.width, sigma)

  for (let y = 0; y < size.height; y += 1) {
    stretchRow(plane, stretch, y, soft)
    mix(soft, y)
  }
}

/**
 * Takes the digital edge off everywhere, then blurs towards the corners like an old lens.
 * Both blurs come from one small copy.
 * @param {Float32Array} graded
 * @param {Size} size
 * @param {GradeSettings} settings
 * @returns {void}
 */
export function applyBlur(graded, size, settings) {
  const { soften, edgeBlur } = settings
  const small = smallSize(size.width, size.height, SOFTEN_SHORT_SIDE)
  const short = Math.min(size.width, size.height) / small.factor
  const across = edgeColumns(size.width)
  const stride = size.width * 3

  for (let channel = 0; channel < 3; channel += 1) {
    const plane = shrinkChannel(graded, channel, size, small)
    const wide = plane.slice()

    if (soften > 0) {
      eachSoftRow(plane, { size, small, sigma: SOFTEN_SIGMA * short }, (soft, y) => {
        mixRow(graded, y * stride + channel, soft, soften / 100)
      })
    }

    if (edgeBlur > 0) {
      const amount = Math.min(1, edgeBlur / EDGE_FULL)

      eachSoftRow(wide, { size, small, sigma: edgeSigma(edgeBlur) * short }, (soft, y) => {
        const down = (((y + 0.5) / size.height) * 2 - 1) ** 2 / 2

        mixEdgeRow(graded, y * stride + channel, soft, { across, down, amount })
      })
    }
  }
}
