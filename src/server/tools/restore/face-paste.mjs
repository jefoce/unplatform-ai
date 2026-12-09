// @ts-check
import {
  applySimilarity,
  sampleChannel,
  sampleChannelArea,
  samplingFootprint,
} from './face-geometry.mjs'

/**
 * @typedef {import('./face-geometry.mjs').RgbaImage} RgbaImage
 */

/**
 * @param {{ gray: Uint8Array, width: number, height: number }} params
 * @returns {RgbaImage}
 */
function grayToRgba(params) {
  const { gray, width, height } = params
  const data = new Uint8ClampedArray(width * height * 4)

  for (let index = 0; index < width * height; index += 1) {
    const value = gray[index] ?? 0

    data[index * 4] = value
    data[index * 4 + 1] = value
    data[index * 4 + 2] = value
    data[index * 4 + 3] = 255
  }

  return { width, height, data }
}

/**
 * @param {{ target: RgbaImage, restored: RgbaImage, mask: Uint8Array, inverse: import('./face-geometry.mjs').Similarity, bounds: { left: number, top: number, right: number, bottom: number } }} params
 */
export function pasteFace(params) {
  const { target, restored, mask, inverse, bounds } = params
  const maskImage = grayToRgba({ gray: mask, width: restored.width, height: restored.height })
  const footprint = samplingFootprint(inverse)

  for (let y = bounds.top; y < bounds.bottom; y += 1) {
    for (let x = bounds.left; x < bounds.right; x += 1) {
      const point = applySimilarity({ x, y }, inverse)

      if (
        point.x < 0 ||
        point.y < 0 ||
        point.x > restored.width - 1 ||
        point.y > restored.height - 1
      ) {
        continue
      }

      const maskValue =
        sampleChannel({ image: maskImage, x: point.x, y: point.y, channel: 0 }) / 255

      if (maskValue <= 0) {
        continue
      }

      const index = (y * target.width + x) * 4

      for (let channel = 0; channel < 3; channel += 1) {
        const source = sampleChannelArea({
          image: restored,
          x: point.x,
          y: point.y,
          channel,
          footprint,
        })
        const current = target.data[index + channel] ?? 0

        target.data[index + channel] = Math.round(source * maskValue + current * (1 - maskValue))
      }
    }
  }
}
