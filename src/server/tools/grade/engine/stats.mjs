// @ts-check
import { fastDecode, toOklab } from './color.mjs'

/** Most pixels one measurement reads. More never moves a mean by a visible step. */
const SAMPLE_PIXELS = 65_536

/**
 * @param {Uint8Array} pixels
 * @param {number} index
 * @returns {[number, number, number]}
 */
function labAt(pixels, index) {
  return toOklab([
    fastDecode((pixels[index] ?? 0) / 255),
    fastDecode((pixels[index + 1] ?? 0) / 255),
    fastDecode((pixels[index + 2] ?? 0) / 255),
  ])
}

/**
 * Mean and spread of a picture per OKLab channel. See-through pixels do not count.
 * @param {Uint8Array} pixels
 * @param {3 | 4} channels
 * @returns {{ mean: number[], spread: number[] }}
 */
export function pictureStats(pixels, channels) {
  const total = pixels.length / channels
  const step = Math.max(1, Math.floor(total / SAMPLE_PIXELS)) * channels
  const sum = [0, 0, 0]
  const squares = [0, 0, 0]
  let count = 0

  for (let index = 0; index < pixels.length; index += step) {
    if (channels === 4 && (pixels[index + 3] ?? 0) < 128) {
      continue
    }

    const lab = labAt(pixels, index)

    for (const channel of /** @type {const} */ ([0, 1, 2])) {
      sum[channel] = (sum[channel] ?? 0) + lab[channel]
      squares[channel] = (squares[channel] ?? 0) + lab[channel] * lab[channel]
    }

    count += 1
  }

  const size = Math.max(1, count)
  const mean = sum.map((value) => value / size)

  const spread = squares.map((value, channel) => {
    return Math.sqrt(Math.max(0, value / size - (mean[channel] ?? 0) ** 2))
  })

  return { mean, spread }
}
