// @ts-check
import { clampUnit, fastDecode, fastEncode, lumaOf } from './color.mjs'
import { grainOffset, TILE_SIDE } from './grain.mjs'

/**
 * @typedef {{ width: number, height: number }} Size
 * @typedef {Uint8Array | Uint8ClampedArray} Pixels
 */

/**
 * Squared distance from the middle along one axis, 0.5 at the edge.
 * @param {number} length
 * @returns {Float32Array}
 */
function axisDistance(length) {
  return Float32Array.from({ length }, (_, index) => {
    return (((index + 0.5) / length) * 2 - 1) ** 2 / 2
  })
}

/**
 * Darkens or lightens the corners in linear light.
 * @param {Float32Array} graded
 * @param {Size} size
 * @param {number} vignette
 * @returns {void}
 */
export function applyVignette(graded, size, vignette) {
  const across = axisDistance(size.width)
  const down = axisDistance(size.height)
  const amount = vignette > 0 ? 0.0075 * vignette : 0.006 * vignette

  for (let index = 0; index < graded.length; index += 3) {
    const pixel = index / 3
    const x = across[pixel % size.width] ?? 0
    const y = down[(pixel / size.width) | 0] ?? 0
    const edge = clampUnit((x + y - 0.25) / 0.75)

    if (edge === 0) {
      continue
    }

    const gain = 1 - amount * edge * edge * (3 - 2 * edge)

    for (let channel = index; channel < index + 3; channel += 1) {
      graded[channel] = fastEncode(Math.min(1, fastDecode(graded[channel] ?? 0) * gain))
    }
  }
}

/**
 * Adds film grain, strongest in the middle tones. Each colour can carry some of its own.
 * @param {Float32Array} graded
 * @param {Size} size
 * @param {{ tile: Float32Array, amount: number, color: number, frame: number }} grain
 * @returns {void}
 */
export function applyGrain(graded, size, grain) {
  const { tile, amount, frame } = grain
  const offset = grainOffset(frame)
  const wrap = TILE_SIDE - 1
  const own = grain.color / 100
  const shared = 1 - own

  for (let index = 0; index < graded.length; index += 3) {
    const pixel = index / 3
    const row = ((((pixel / size.width) | 0) + offset.y) & wrap) * TILE_SIDE
    const x = (pixel % size.width) + offset.x
    const noise = (tile[row + (x & wrap)] ?? 0) * shared
    const red = graded[index] ?? 0
    const green = graded[index + 1] ?? 0
    const blue = graded[index + 2] ?? 0
    const luma = lumaOf(red, green, blue)
    const gain = 0.0008 * amount * (0.35 + 2.6 * luma * (1 - luma))

    graded[index] = red + (noise + (tile[row + ((x + 131) & wrap)] ?? 0) * own) * gain
    graded[index + 1] = green + (noise + (tile[row + ((x + 257) & wrap)] ?? 0) * own) * gain
    graded[index + 2] = blue + (noise + (tile[row + ((x + 389) & wrap)] ?? 0) * own) * gain
  }
}

/**
 * Uneven light of a projector, the same for the whole frame.
 * @param {Float32Array} graded
 * @param {number} gain
 * @returns {void}
 */
export function applyFlicker(graded, gain) {
  for (let index = 0; index < graded.length; index += 1) {
    graded[index] = Math.max(0, Math.min(1, (graded[index] ?? 0) * gain))
  }
}

/**
 * Mixes the colours of the grade with the picture before any film or lens effect.
 * @param {Pixels} source
 * @param {Float32Array} graded
 * @param {{ channels: number, strength: number }} options
 * @returns {void}
 */
export function mixStrength(source, graded, options) {
  const { channels } = options
  const mix = options.strength / 100

  for (let from = 0, to = 0; from < graded.length; from += 3, to += channels) {
    for (let channel = 0; channel < 3; channel += 1) {
      const original = (source[to + channel] ?? 0) / 255

      graded[from + channel] = original + ((graded[from + channel] ?? 0) - original) * mix
    }
  }
}

/**
 * Rounds to bytes. Alpha is copied unchanged.
 * @param {Pixels} source
 * @param {Float32Array} graded
 * @param {Uint8Array} out Not clamped bytes, because the rounding happens here.
 * @param {number} channels
 * @returns {void}
 */
export function writePixels(source, graded, out, channels) {
  for (let from = 0, to = 0; from < graded.length; from += 3, to += channels) {
    for (let channel = 0; channel < 3; channel += 1) {
      out[to + channel] = Math.max(0, Math.min(255, (graded[from + channel] ?? 0) * 255)) + 0.5
    }

    if (channels === 4) {
      out[to + 3] = source[to + 3] ?? 255
    }
  }
}
