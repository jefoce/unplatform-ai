// @ts-check

const DECODE_STEPS = 1024
const ENCODE_STEPS = 16_384

/**
 * @param {number} value
 * @param {number} min
 * @param {number} max
 * @returns {number}
 */
export function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value))
}

/**
 * @param {number} value
 * @returns {number}
 */
export function clampUnit(value) {
  return clamp(value, 0, 1)
}

/**
 * sRGB value to linear light.
 * @param {number} value
 * @returns {number}
 */
export function decodeSrgb(value) {
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
}

/**
 * Linear light to sRGB. Negative light mirrors, so a colour outside the range stays smooth.
 * @param {number} value
 * @returns {number}
 */
export function encodeSrgb(value) {
  const size = Math.abs(value)
  const encoded = size <= 0.0031308 ? size * 12.92 : 1.055 * size ** (1 / 2.4) - 0.055

  return value < 0 ? -encoded : encoded
}

/**
 * Rec. 709 luma.
 * @param {number} red
 * @param {number} green
 * @param {number} blue
 * @returns {number}
 */
export function lumaOf(red, green, blue) {
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue
}

/**
 * @param {number} steps
 * @param {(value: number) => number} curve
 * @returns {Float32Array}
 */
function curveTable(steps, curve) {
  return Float32Array.from({ length: steps + 1 }, (_, index) => curve(index / steps))
}

const DECODE_TABLE = curveTable(DECODE_STEPS, decodeSrgb)
const ENCODE_TABLE = curveTable(ENCODE_STEPS, encodeSrgb)

/**
 * Table lookup of `decodeSrgb` for a value from 0 to 1.
 * @param {number} value
 * @returns {number}
 */
export function fastDecode(value) {
  return DECODE_TABLE[(value * DECODE_STEPS + 0.5) | 0] ?? 0
}

/**
 * Table lookup of `encodeSrgb` for a value from 0 to 1.
 * @param {number} value
 * @returns {number}
 */
export function fastEncode(value) {
  return ENCODE_TABLE[(value * ENCODE_STEPS + 0.5) | 0] ?? 0
}

/**
 * Linear light to OKLab. Matrices: https://bottosson.github.io/posts/oklab/ (public domain).
 * @param {readonly [number, number, number]} rgb
 * @returns {[number, number, number]}
 */
export function toOklab(rgb) {
  const [red, green, blue] = rgb
  const l = Math.cbrt(0.4122214708 * red + 0.5363325363 * green + 0.0514459929 * blue)
  const m = Math.cbrt(0.2119034982 * red + 0.6806995451 * green + 0.1073969566 * blue)
  const s = Math.cbrt(0.0883024619 * red + 0.2817188376 * green + 0.6299787005 * blue)

  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ]
}

/**
 * OKLab to linear light. The result can leave 0 to 1.
 * @param {readonly [number, number, number]} lab
 * @returns {[number, number, number]}
 */
export function fromOklab(lab) {
  const [light, a, b] = lab
  const l = (light + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (light - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (light - 0.0894841775 * a - 1.291485548 * b) ** 3

  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ]
}
