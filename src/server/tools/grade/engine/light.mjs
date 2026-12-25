// @ts-check
import { clampUnit, fastDecode, fastEncode, lumaOf } from './color.mjs'
import { blurPlane, shrinkChannel, smallSize, stretchRow } from './planes.mjs'

/**
 * @typedef {import('./settings.mjs').GradeSettings} GradeSettings
 * @typedef {{ width: number, height: number }} Size
 * @typedef {readonly [Float32Array, Float32Array, Float32Array]} Planes
 */

const GLOW_SHORT_SIDE = 270
const SOFTEN_SHORT_SIDE = 400

/** Halation is a red glow, so green and blue get a small part of it. */
const HALATION_TINT = /** @type {const} */ ([1, 0.25, 0.05])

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
    const edge = clampUnit((lumaOf(r, g, b) - 0.65) / 0.3)
    const weight = edge * edge * (3 - 2 * edge)

    red[index] = fastDecode(r) * weight
    green[index] = fastDecode(g) * weight
    blue[index] = fastDecode(b) * weight
    luma[index] = lumaOf(red[index] ?? 0, green[index] ?? 0, blue[index] ?? 0)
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
    const glow = (halation[x] ?? 0) * halationGain
    const screen = (bloom[x] ?? 0) * bloomGain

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
  const halation = new Float32Array(size.width)
  const bloom = new Float32Array(size.width)

  blurPlane(bright, small.width, 0.008 * short)

  for (const plane of planes) {
    blurPlane(plane, small.width, 0.02 * short)
  }

  for (let y = 0; y < size.height; y += 1) {
    stretchRow(bright, small, y, halation)

    for (const channel of /** @type {const} */ ([0, 1, 2])) {
      stretchRow(planes[channel], small, y, bloom)
      addLight(graded, y * size.width * 3 + channel, {
        halation,
        halationGain: 0.006 * settings.halation * HALATION_TINT[channel],
        bloom,
        bloomGain: 0.005 * settings.bloom,
      })
    }
  }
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
 * Mixes a small blur back in to take the digital edge off.
 * @param {Float32Array} graded
 * @param {Size} size
 * @param {GradeSettings} settings
 * @returns {void}
 */
export function applySoften(graded, size, settings) {
  const small = smallSize(size.width, size.height, SOFTEN_SHORT_SIDE)
  const short = Math.min(size.width, size.height) / small.factor
  const soft = new Float32Array(size.width)

  for (let channel = 0; channel < 3; channel += 1) {
    const plane = shrinkChannel(graded, channel, size, small)

    blurPlane(plane, small.width, 0.0025 * short)

    for (let y = 0; y < size.height; y += 1) {
      stretchRow(plane, small, y, soft)
      mixRow(graded, y * size.width * 3 + channel, soft, 0.007 * settings.soften)
    }
  }
}
