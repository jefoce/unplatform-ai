// @ts-check
import { open } from 'node:fs/promises'

import sharp from '../onnx/sharp-engine.mjs'

import { rgbBytes, unitByte } from '../onnx/image-bytes.mjs'
import { decodeRgba, toArrayBuffer } from '../onnx/image-decode.mjs'
import { toTensor } from '../onnx/tensors.mjs'
import { cropMap, scaleRect } from './content.mjs'
import { normalizeDepth, orientDepth } from './render.mjs'
import { upsampleDepth } from './upsample.mjs'

const IMAGENET_MEAN = [0.485, 0.456, 0.406]
const IMAGENET_STD = [0.229, 0.224, 0.225]

// Hugging Face resample values follow the PIL enum: 0 nearest, 1 lanczos,
// 2 bilinear, 3 bicubic, 4 box, 5 hamming. Sharp has no box or hamming,
// so those two use cubic.
/** @type {readonly ['nearest', 'lanczos3', 'linear', 'cubic', 'cubic', 'cubic']} */
const RESAMPLE_KERNELS = ['nearest', 'lanczos3', 'linear', 'cubic', 'cubic', 'cubic']

/**
 * Measured DA3 input: pixel_values float32 with dims
 * ['batch_size','num_images',3,'height','width']. Outputs are predicted_depth,
 * confidence, extrinsics and intrinsics, and only predicted_depth is used.
 */
const DEPTH_OUTPUT_NAME = 'predicted_depth'

/**
 * @typedef {object} DepthRequest
 * @property {number} [id]
 * @property {string} modelPath
 * @property {number} [idleMs]
 * @property {number} width
 * @property {number} height
 * @property {ArrayBuffer} data
 * @property {number} [size]
 * @property {number} [multipleOf]
 * @property {number} [resample]
 * @property {readonly number[]} [mean]
 * @property {readonly number[]} [std]
 * @property {string} [scratchPath]
 * @property {number} [scratchIndex]
 * @property {string} [type]
 * @property {string} [sourcePath]
 * @property {number} [maxImagePixels]
 * @property {string} [depthMode]
 * @property {boolean} [isNearDark]
 */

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
async function prepare(params) {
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
function planes(pixels, width, height, mean, std) {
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
function readOutput(output) {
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
function inputRank(session) {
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
function isDynamicSpatial(session) {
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
function inputDims(rank, height, width) {
  if (rank === 4) {
    return [1, 3, height, width]
  }

  if (rank === 5) {
    return [1, 1, 3, height, width]
  }

  throw new Error(`Depth model input rank ${rank} is not supported`)
}

/**
 * Runs the depth model on one frame and returns its content map, no padding.
 * @param {import('../onnx/worker-core.mjs').WorkerCore} core
 * @param {DepthRequest} request
 * @returns {Promise<{ output: { data: Float32Array, width: number, height: number }, epUsed?: string }>}
 */
async function runDepthMap(core, request) {
  const size = request.size ?? 518
  const multipleOf = request.multipleOf ?? 14
  const mean = request.mean ?? IMAGENET_MEAN
  const std = request.std ?? IMAGENET_STD

  const { value, epUsed } = await core.run({
    modelPath: request.modelPath,
    models: [request.modelPath],
    execute: async (sessions) => {
      const [model] = sessions

      if (!model) {
        throw new Error('Depth session is missing')
      }

      const inputName = model.session.inputNames[0]

      if (inputName === undefined) {
        throw new Error('Depth model has no input')
      }

      const prepared = await prepare({
        data: new Uint8Array(request.data),
        width: request.width,
        height: request.height,
        size,
        multipleOf,
        resample: request.resample ?? 3,
        isDynamic: isDynamicSpatial(model.session),
      })
      const dims = inputDims(inputRank(model.session), prepared.height, prepared.width)
      const tensor = toTensor(
        planes(prepared.pixels, prepared.width, prepared.height, mean, std),
        dims,
      )
      const outputs = await model.session.run({ [inputName]: tensor })
      const first = outputs[DEPTH_OUTPUT_NAME]

      if (!first) {
        throw new Error(`Depth model returned no ${DEPTH_OUTPUT_NAME} output`)
      }

      const output = readOutput(first)
      const content = scaleRect(
        prepared.content,
        prepared.width,
        prepared.height,
        output.width,
        output.height,
      )

      return cropMap(output, content)
    },
  })

  return {
    output: /** @type {{ data: Float32Array, width: number, height: number }} */ (value),
    epUsed,
  }
}

/**
 * Source luminance, one byte per pixel, used as the upsample guide.
 * @param {Uint8Array | Uint8ClampedArray} bytes
 * @param {number} width
 * @param {number} height
 * @param {number} channels
 * @returns {Uint8Array}
 */
function luminance(bytes, width, height, channels) {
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

/**
 * Upsamples the content map to the source size, guided by the source luminance.
 * @param {{ data: Float32Array, width: number, height: number }} content
 * @param {Uint8Array} guide
 * @param {number} outWidth
 * @param {number} outHeight
 * @returns {{ data: Float32Array, width: number, height: number }}
 */
function guidedContent(content, guide, outWidth, outHeight) {
  if (content.width === outWidth && content.height === outHeight) {
    return content
  }

  return {
    data: upsampleDepth({ depth: content, guide, outWidth, outHeight }),
    width: outWidth,
    height: outHeight,
  }
}

/**
 * @param {import('../onnx/worker-core.mjs').WorkerCore} core
 * @param {DepthRequest} request
 * @returns {Promise<import('../onnx/worker-core.mjs').WorkerReply>}
 */
async function inferDepth(core, request) {
  const { output: content, epUsed } = await runDepthMap(core, request)
  const guide = luminance(new Uint8Array(request.data), request.width, request.height, 3)
  const output = guidedContent(content, guide, request.width, request.height)

  if (typeof request.scratchPath === 'string') {
    const { min, max } = finiteRange(output.data)

    await writeScratch({
      path: request.scratchPath,
      index: request.scratchIndex ?? 0,
      data: output.data,
    })

    return {
      result: {
        type: 'result',
        id: request.id,
        width: output.width,
        height: output.height,
        channels: 1,
        dtype: 'f32',
        min,
        max,
        epUsed,
      },
    }
  }

  const data = /** @type {ArrayBuffer} */ (output.data.buffer)

  return {
    result: {
      type: 'result',
      id: request.id,
      width: output.width,
      height: output.height,
      channels: 1,
      dtype: 'f32',
      data,
      epUsed,
    },
    transfer: [data],
  }
}

/**
 * Finite min and max of one depth map, skipping NaN and infinities.
 * @param {Float32Array} data
 * @returns {{ min: number, max: number }}
 */
function finiteRange(data) {
  let min = Infinity
  let max = -Infinity

  for (const value of data) {
    if (!Number.isFinite(value)) {
      continue
    }

    min = Math.min(min, value)
    max = Math.max(max, value)
  }

  return { min, max }
}

/**
 * Writes one depth map into the caller's scratch file at its frame offset.
 * The map stays in the engine process, so only its range crosses IPC.
 * @param {{ path: string, index: number, data: Float32Array }} params
 * @returns {Promise<void>}
 */
async function writeScratch(params) {
  const { path, index, data } = params
  const bytes = Buffer.from(data.buffer, data.byteOffset, data.byteLength)
  const handle = await open(path, 'r+')

  try {
    await handle.write(bytes, 0, bytes.length, index * data.byteLength)
  } finally {
    await handle.close()
  }
}

/**
 * Runs one depth map for a source image inside the engine process.
 * The source is decoded and the grayscale PNG encoded here, so only the PNG crosses IPC.
 * @param {import('../onnx/worker-core.mjs').WorkerCore} core
 * @param {DepthRequest} request
 * @returns {Promise<import('../onnx/worker-core.mjs').WorkerReply>}
 */
async function inferDepthImage(core, request) {
  if (typeof request.sourcePath !== 'string') {
    throw new Error('The depth image has no source path')
  }

  const image = await decodeRgba(
    request.sourcePath,
    request.maxImagePixels ?? Number.MAX_SAFE_INTEGER,
  )
  const { output: content, epUsed } = await runDepthMap(core, {
    ...request,
    data: /** @type {ArrayBuffer} */ (rgbBytes(image).buffer),
    width: image.width,
    height: image.height,
  })
  const guide = luminance(image.data, image.width, image.height, 4)
  const output = guidedContent(content, guide, image.width, image.height)
  const oriented = orientDepth(normalizeDepth(output.data), request.depthMode ?? 'inverse')
  const bytes = new Uint8Array(oriented.length)

  for (const [index, value] of oriented.entries()) {
    const near = request.isNearDark ? 1 - value : value
    bytes[index] = unitByte(Math.max(0, Math.min(1, near)))
  }

  const png = await sharp(Buffer.from(bytes), {
    raw: { width: output.width, height: output.height, channels: 1 },
  })
    .toColourspace('b-w')
    .png()
    .toBuffer()
  const data = toArrayBuffer(new Uint8Array(png))

  return {
    result: {
      type: 'image',
      id: request.id,
      width: image.width,
      height: image.height,
      ext: 'png',
      hasAlpha: false,
      data,
      epUsed,
    },
    transfer: [data],
  }
}

/**
 * @param {import('../onnx/worker-core.mjs').WorkerCore} core
 * @param {unknown} message
 * @returns {Promise<import('../onnx/worker-core.mjs').WorkerReply>}
 */
export async function handle(core, message) {
  const request = /** @type {DepthRequest} */ (message)

  try {
    if (request.type === 'depth-image') {
      return await inferDepthImage(core, request)
    }

    return await inferDepth(core, request)
  } finally {
    core.armIdle(request.idleMs)
  }
}
