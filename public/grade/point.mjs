// @ts-check
import { clamp, clampUnit, decodeSrgb, encodeSrgb, fromOklab, lumaOf, toOklab } from './color.mjs'

/**
 * @typedef {import('./settings.mjs').GradeSettings} GradeSettings
 * @typedef {[number, number, number]} Rgb
 */

const TONE_PIVOT = 0.4614
const SKIN_HUE = 50
const DEGREES = 180 / Math.PI

/**
 * Moves the colour statistics toward the reference picture.
 * @param {Rgb} rgb
 * @param {GradeSettings} settings
 * @returns {Rgb}
 */
function matchReference(rgb, settings) {
  const stats = settings.matchStats

  if (settings.match <= 0 || stats === null) {
    return rgb
  }

  const amount = settings.match / 100
  const lab = toOklab(rgb)

  for (const channel of /** @type {const} */ ([0, 1, 2])) {
    const sourceMean = stats.sourceMean[channel] ?? 0
    const sourceSpread = Math.max(1e-4, stats.sourceSpread[channel] ?? 0)
    const scale = clamp((stats.referenceSpread[channel] ?? 0) / sourceSpread, 0.5, 2)
    const target = (lab[channel] - sourceMean) * scale + (stats.referenceMean[channel] ?? 0)

    lab[channel] += amount * (target - lab[channel])
  }

  const [red, green, blue] = fromOklab(lab)

  return [Math.max(0, red), Math.max(0, green), Math.max(0, blue)]
}

/**
 * Exposure in stops, then warmth and tint as gains that keep white at the same luma.
 * @param {Rgb} rgb
 * @param {GradeSettings} settings
 * @returns {Rgb}
 */
function balance(rgb, settings) {
  const red = 2 ** (0.0035 * settings.warmth)
  const green = 2 ** (-0.0025 * settings.tint)
  const blue = 2 ** (-0.0035 * settings.warmth)
  const gain = 2 ** settings.exposure / lumaOf(red, green, blue)

  return [rgb[0] * red * gain, rgb[1] * green * gain, rgb[2] * blue * gain]
}

/**
 * Soft shoulder that only exists above zero exposure, so a neutral grade stays exact.
 * @param {number} value
 * @param {number} exposure
 * @returns {number}
 */
function shoulder(value, exposure) {
  const start = 1 - 0.25 * clampUnit(exposure)

  if (start === 1 || value <= start) {
    return Math.min(1, value)
  }

  return start + (1 - start) * (1 - Math.exp(-(value - start) / (1 - start)))
}

/**
 * @param {number} value
 * @param {number} contrast
 * @returns {number}
 */
function contrastCurve(value, contrast) {
  const gamma = 2 ** (contrast / 100)

  if (value < TONE_PIVOT) {
    return TONE_PIVOT * (value / TONE_PIVOT) ** gamma
  }

  return 1 - (1 - TONE_PIVOT) * ((1 - value) / (1 - TONE_PIVOT)) ** gamma
}

/**
 * Tone curve on encoded luma for shoulder, contrast, highlights and shadows.
 * @param {number} value
 * @param {GradeSettings} settings
 * @returns {number}
 */
export function toneCurve(value, settings) {
  const light = contrastCurve(shoulder(value, settings.exposure), settings.contrast)
  const highlights = settings.highlights * light * light * (1 - light)
  const shadows = settings.shadows * light * (1 - light) * (1 - light)

  return clampUnit(light + 0.008 * (highlights + shadows))
}

/**
 * @param {Rgb} rgb
 * @param {GradeSettings} settings
 * @returns {Rgb}
 */
function tone(rgb, settings) {
  const luma = lumaOf(rgb[0], rgb[1], rgb[2])

  const isNeutral =
    settings.exposure <= 0 &&
    settings.contrast === 0 &&
    settings.highlights === 0 &&
    settings.shadows === 0

  if (isNeutral || luma <= 0) {
    return rgb
  }

  const scale = decodeSrgb(toneCurve(encodeSrgb(luma), settings)) / luma

  return [rgb[0] * scale, rgb[1] * scale, rgb[2] * scale]
}

/**
 * Vibrance weight. Vivid colours move less, and a boost spares skin hues.
 * @param {number} a
 * @param {number} b
 * @param {number} vibrance
 * @returns {number}
 */
function vibranceScale(a, b, vibrance) {
  const chroma = Math.hypot(a, b)
  let guard = 1

  if (vibrance > 0) {
    const hue = Math.atan2(b, a) * DEGREES
    const distance = ((hue - SKIN_HUE + 540) % 360) - 180

    guard = 1 - 0.6 * Math.exp(-((distance / 25) ** 2))
  }

  return 1 + (vibrance / 100) * (1 - clampUnit(chroma / 0.25)) * guard
}

/**
 * Saturation, vibrance and split tone in OKLab.
 * @param {Rgb} rgb
 * @param {GradeSettings} settings
 * @returns {Rgb}
 */
function colour(rgb, settings) {
  const { saturation, vibrance, splitAmount } = settings

  if (saturation === 0 && vibrance === 0 && splitAmount === 0) {
    return rgb
  }

  const [light, a, b] = toOklab(rgb)
  const scale = (1 + saturation / 100) * vibranceScale(a, b, vibrance)
  const level = clampUnit(light)
  const split = 0.0032 * level * (1 - level) * splitAmount
  const shadowHue = settings.splitShadowHue / DEGREES
  const highlightHue = settings.splitHighlightHue / DEGREES
  const splitA = (1 - level) * Math.cos(shadowHue) + level * Math.cos(highlightHue)
  const splitB = (1 - level) * Math.sin(shadowHue) + level * Math.sin(highlightHue)

  return fromOklab([light, a * scale + split * splitA, b * scale + split * splitB])
}

/**
 * Steps 1 to 7 for one sRGB colour. The result is unclamped on purpose:
 * the clamp runs after the table lookup, so the table has no kink to smear.
 * @param {Rgb} srgb
 * @param {GradeSettings} settings
 * @returns {Rgb}
 */
export function gradePoint(srgb, settings) {
  const linear = /** @type {Rgb} */ (srgb.map((value) => decodeSrgb(value)))
  const balanced = balance(matchReference(linear, settings), settings)
  const graded = colour(tone(balanced, settings), settings)
  const lift = 0.0012 * settings.fade

  return /** @type {Rgb} */ (graded.map((value) => lift + encodeSrgb(value) * (1 - lift)))
}
