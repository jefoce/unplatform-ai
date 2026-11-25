// @ts-check
import * as ort from 'onnxruntime-node'
import sharp from 'sharp'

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
 */

/**
 * @typedef {object} PreprocessParams
 * @property {Uint8Array} data
 * @property {number} width
 * @property {number} height
 * @property {number} size
 * @property {number} multipleOf
 * @property {number} resample
 * @property {readonly number[]} mean
 * @property {readonly number[]} std
 */

export function executionProviders() {
  return []
}

/**
 * @param {Float32Array} data
 * @param {readonly number[]} dims
 * @returns {import('onnxruntime-node').Tensor}
 */
function toTensor(data, dims) {
  return new ort.Tensor('float32', data, dims)
}

/**
 * Resizes inside the square the model expects, both sides a multiple of 14.
 * @param {number} width
 * @param {number} height
 * @param {number} size
 * @param {number} multipleOf
 * @returns {{ width: number, height: number }}
 */
function targetSize(width, height, size, multipleOf) {
  const scale = size / Math.max(width, height)
  const scaledWidth = Math.floor((width * scale) / multipleOf) * multipleOf
  const scaledHeight = Math.floor((height * scale) / multipleOf) * multipleOf

  return {
    width: Math.max(multipleOf, scaledWidth),
    height: Math.max(multipleOf, scaledHeight),
  }
}

/**
 * @param {PreprocessParams} params
 * @returns {Promise<Uint8ClampedArray>}
 */
async function prepare(params) {
  const { data, width, height, size, multipleOf, resample } = params
  const target = targetSize(width, height, size, multipleOf)
  const kernel = RESAMPLE_KERNELS[resample] ?? 'lanczos3'

  const { data: pixels } = await sharp(data, {
    raw: { width, height, channels: 3 },
  })
    .resize(target.width, target.height, { kernel })
    .extend({
      top: Math.floor((size - target.height) / 2),
      bottom: Math.ceil((size - target.height) / 2),
      left: Math.floor((size - target.width) / 2),
      right: Math.ceil((size - target.width) / 2),
      extendWith: 'copy',
    })
    .raw()
    .toBuffer({ resolveWithObject: true })

  return new Uint8ClampedArray(pixels)
}

/**
 * @param {Uint8ClampedArray} pixels
 * @param {number} size
 * @param {readonly number[]} mean
 * @param {readonly number[]} std
 * @returns {Float32Array}
 */
function planes(pixels, size, mean, std) {
  const out = new Float32Array(3 * size * size)
  const plane = size * size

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
 * Rank 4 is NCHW. Rank 5 adds the num_images axis the DA3 export declares.
 * @param {number} rank
 * @param {number} size
 * @returns {readonly number[]}
 */
function inputDims(rank, size) {
  if (rank === 4) {
    return [1, 3, size, size]
  }

  if (rank === 5) {
    return [1, 1, 3, size, size]
  }

  throw new Error(`Depth model input rank ${rank} is not supported`)
}

/**
 * @param {import('../onnx/worker-core.mjs').WorkerCore} core
 * @param {DepthRequest} request
 * @returns {Promise<import('../onnx/worker-core.mjs').WorkerReply>}
 */
async function inferDepth(core, request) {
  const size = request.size ?? 518
  const multipleOf = request.multipleOf ?? 14
  const mean = request.mean ?? IMAGENET_MEAN
  const std = request.std ?? IMAGENET_STD
  const pixels = await prepare({
    data: new Uint8Array(request.data),
    width: request.width,
    height: request.height,
    size,
    multipleOf,
    resample: request.resample ?? 3,
    mean,
    std,
  })

  const { value } = await core.run({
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

      const dims = inputDims(inputRank(model.session), size)
      const tensor = toTensor(planes(pixels, size, mean, std), dims)
      const outputs = await model.session.run({ [inputName]: tensor })
      const first = outputs[DEPTH_OUTPUT_NAME]

      if (!first) {
        throw new Error(`Depth model returned no ${DEPTH_OUTPUT_NAME} output`)
      }

      return readOutput(first)
    },
  })

  const output = /** @type {{ data: Float32Array, width: number, height: number }} */ (value)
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
    return await inferDepth(core, request)
  } finally {
    core.armIdle(request.idleMs)
  }
}
