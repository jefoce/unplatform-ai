// @ts-check
import sharp from '../onnx/sharp-engine.mjs'

/**
 * @typedef {object} FramePixels
 * @property {number} width
 * @property {number} height
 * @property {number} channels
 * @property {ArrayBuffer} data
 *
 * @typedef {object} MaskPixels
 * @property {number} width
 * @property {number} height
 * @property {ArrayBuffer} data
 *
 * @typedef {object} ContentBox
 * @property {number} width
 * @property {number} height
 * @property {number} left
 * @property {number} top
 *
 * @typedef {object} GreenFrameParams
 * @property {FramePixels} original
 * @property {MaskPixels} mask
 * @property {ContentBox | null} content
 * @property {keyof import('sharp').KernelEnum} kernel
 * @property {'soft' | 'hard'} edge
 * @property {readonly [number, number, number]} green
 * @property {number} alphaMin
 * @property {number} hardThreshold
 */

/**
 * @param {Float32Array} mask
 * @param {ContentBox} content
 * @param {number} maskWidth
 * @returns {Float32Array}
 */
function cropMask(mask, content, maskWidth) {
  const data = new Float32Array(content.width * content.height)

  for (let row = 0; row < content.height; row += 1) {
    const start = (row + content.top) * maskWidth + content.left

    data.set(mask.subarray(start, start + content.width), row * content.width)
  }

  return data
}

/**
 * @param {GreenFrameParams} params
 * @returns {Promise<Float32Array>}
 */
async function alphaOf(params) {
  const { original, mask, content, kernel } = params
  const source = new Float32Array(mask.data)
  const cropped = content === null ? source : cropMask(source, content, mask.width)
  const width = content === null ? mask.width : content.width
  const height = content === null ? mask.height : content.height

  const bytes = Uint8ClampedArray.from(cropped, (value) => {
    return Math.round(value * 255)
  })

  const decoded = await sharp(Buffer.from(bytes), { raw: { width, height, channels: 1 } })
    .resize(original.width, original.height, { fit: 'fill', kernel })
    .toColourspace('b-w')
    .raw()
    .toBuffer({ resolveWithObject: true })

  return Float32Array.from(decoded.data, (value) => {
    return value / 255
  })
}

/**
 * Composites the mask over the green screen inside the engine child.
 * Returns rgb24 bytes at the original frame size.
 * @param {GreenFrameParams} params
 * @returns {Promise<ArrayBuffer>}
 */
export async function greenFrameBytes(params) {
  const { original, edge, green, alphaMin, hardThreshold } = params
  const mask = await alphaOf(params)
  const [red, greenValue, blue] = green
  const pixels = new Uint8Array(original.data)
  const data = new Uint8Array(original.width * original.height * 3)

  for (const [index, element] of mask.entries()) {
    const source = index * 3
    const alpha = edge === 'hard' ? (element >= hardThreshold ? 1 : 0) : element
    const ratio = alpha >= alphaMin / 255 ? alpha : 0

    data[source] = Math.round((pixels[source] ?? 0) * ratio + red * (1 - ratio))
    data[source + 1] = Math.round((pixels[source + 1] ?? 0) * ratio + greenValue * (1 - ratio))
    data[source + 2] = Math.round((pixels[source + 2] ?? 0) * ratio + blue * (1 - ratio))
  }

  return data.buffer
}
