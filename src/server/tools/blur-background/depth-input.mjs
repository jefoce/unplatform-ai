// @ts-check
import sharp from '../onnx/sharp-engine.mjs'

import { unitByte } from '../onnx/image-bytes.mjs'

// Hugging Face resample values follow the PIL enum: 0 nearest, 1 lanczos,
// 2 bilinear, 3 bicubic, 4 box, 5 hamming. Sharp has no box or hamming,
// so those two use cubic.
/** @type {readonly ['nearest', 'lanczos3', 'linear', 'cubic', 'cubic', 'cubic']} */
const RESAMPLE_KERNELS = ['nearest', 'lanczos3', 'linear', 'cubic', 'cubic', 'cubic']

/**
 * @typedef {object} PreprocessParams
 * @property {Uint8Array} data
 * @property {number} width
 * @property {number} height
 * @property {number} size
 * @property {number} multipleOf
 * @property {number} resample
 * @property {boolean} isDynamic
 */

/**
 * Resizes to the aspect-kept content size, both sides a multiple of 14.
 * Rounds to the nearest multiple so the content aspect stays close to the source.
 * @param {number} width
 * @param {number} height
 * @param {number} size
 * @param {number} multipleOf
 * @returns {{ width: number, height: number }}
 */
function targetSize(width, height, size, multipleOf) {
  const scale = size / Math.max(width, height)
  const longest = Math.max(multipleOf, Math.floor(size / multipleOf) * multipleOf)
  /**
   * @param {number} value
   * @returns {number}
   */
  const roundCells = (value) => {
    const cells = Math.round((value * scale) / multipleOf)

    return Math.max(1, cells) * multipleOf
  }

  return {
    width: Math.min(longest, roundCells(width)),
    height: Math.min(longest, roundCells(height)),
  }
}

/**
 * Resizes the source to the model input, padding only when the model needs a fixed square.
 * Returns the input size and the content rectangle inside it.
 * @param {PreprocessParams} params
 * @returns {Promise<{ pixels: Uint8ClampedArray, width: number, height: number, content: import('./content.mjs').ContentRect }>}
 */
export async function prepare(params) {
  const { data, width, height, size, multipleOf, resample, isDynamic } = params
  const target = targetSize(width, height, size, multipleOf)
  const kernel = RESAMPLE_KERNELS[resample] ?? 'lanczos3'
  let pipeline = sharp(data, {
    raw: { width, height, channels: 3 },
  }).resize(target.width, target.height, { kernel })

  if (!isDynamic) {
    const padLeft = Math.floor((size - target.width) / 2)
    const padTop = Math.floor((size - target.height) / 2)

    pipeline = pipeline.extend({
      top: padTop,
      bottom: size - target.height - padTop,
      left: padLeft,
      right: size - target.width - padLeft,
      extendWith: 'copy',
    })
  }

  const { data: pixels } = await pipeline.raw().toBuffer({ resolveWithObject: true })

  if (isDynamic) {
    return {
      pixels: new Uint8ClampedArray(pixels),
      width: target.width,
      height: target.height,
      content: { left: 0, top: 0, width: target.width, height: target.height },
    }
  }

  const padLeft = Math.floor((size - target.width) / 2)
  const padTop = Math.floor((size - target.height) / 2)

  return {
    pixels: new Uint8ClampedArray(pixels),
    width: size,
    height: size,
    content: { left: padLeft, top: padTop, width: target.width, height: target.height },
  }
}

/**
 * @param {Uint8ClampedArray} pixels
 * @param {number} width
 * @param {number} height
 * @param {readonly number[]} mean
 * @param {readonly number[]} std
 * @returns {Float32Array}
 */
export function planes(pixels, width, height, mean, std) {
  const plane = width * height
  const out = new Float32Array(3 * plane)

  for (let index = 0; index < plane; index += 1) {
    for (let channel = 0; channel < 3; channel += 1) {
      const value = (pixels[index * 3 + channel] ?? 0) / 255
      out[channel * plane + index] = (value - (mean[channel] ?? 0)) / (std[channel] ?? 1)
    }
  }

  return out
}

/**
 * @param {import('onnxruntime-node').Tensor} output
 * @returns {{ data: Float32Array, width: number, height: number }}
 */
export function readOutput(output) {
  if (!(output.data instanceof Float32Array)) {
    throw new Error('Depth model returned no float tensor')
  }

  const dims = output.dims
  const height = dims[dims.length - 2]
  const width = dims[dims.length - 1]

  if (typeof width !== 'number' || typeof height !== 'number') {
    throw new Error('Depth model returned a bad shape')
  }

  return { data: output.data, width, height }
}

/**
 * Rank of the first tensor input, 0 when the model declares none.
 * @param {import('onnxruntime-node').InferenceSession} session
 * @returns {number}
 */
export function inputRank(session) {
  const metadata = session.inputMetadata?.[0]

  if (metadata?.isTensor !== true) {
    return 0
  }

  return metadata.shape.length
}

/**
 * True when the model declares a spatial axis it will accept any size for.
 * @param {import('onnxruntime-node').InferenceSession} session
 * @returns {boolean}
 */
export function isDynamicSpatial(session) {
  const metadata = session.inputMetadata?.[0]
  const shape = metadata?.isTensor === true ? metadata.shape : []
  const height = shape[shape.length - 2]
  const width = shape[shape.length - 1]

  return !isFixedDim(height) || !isFixedDim(width)
}

/**
 * @param {number | string | undefined} value
 * @returns {boolean}
 */
function isFixedDim(value) {
  return typeof value === 'number' && value > 0
}

/**
 * Rank 4 is NCHW. Rank 5 adds the num_images axis the DA3 export declares.
 * @param {number} rank
 * @param {number} height
 * @param {number} width
 * @returns {readonly number[]}
 */
export function inputDims(rank, height, width) {
  if (rank === 4) {
    return [1, 3, height, width]
  }

  if (rank === 5) {
    return [1, 1, 3, height, width]
  }

  throw new Error(`Depth model input rank ${rank} is not supported`)
}

/**
 * Source luminance, one byte per pixel, used as the upsample guide.
 * @param {Uint8Array | Uint8ClampedArray} bytes
 * @param {number} width
 * @param {number} height
 * @param {number} channels
 * @returns {Uint8Array}
 */
export function luminance(bytes, width, height, channels) {
  const out = new Uint8Array(width * height)

  for (let index = 0; index < out.length; index += 1) {
    const offset = index * channels
    const value =
      (0.299 * (bytes[offset] ?? 0) +
        0.587 * (bytes[offset + 1] ?? 0) +
        0.114 * (bytes[offset + 2] ?? 0)) /
      255

    out[index] = unitByte(value)
  }

  return out
}
