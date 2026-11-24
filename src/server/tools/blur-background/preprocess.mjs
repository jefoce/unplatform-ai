// @ts-check
import * as ort from 'onnxruntime-node'
import sharp from 'sharp'

const IMAGENET_MEAN = [0.485, 0.456, 0.406]
const IMAGENET_STD = [0.229, 0.224, 0.225]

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
 * @param {Uint8Array} data
 * @param {number} width
 * @param {number} height
 * @param {number} size
 * @param {number} multipleOf
 * @returns {Promise<Uint8ClampedArray>}
 */
async function prepare(data, width, height, size, multipleOf) {
  const target = targetSize(width, height, size, multipleOf)

  const { data: pixels } = await sharp(data, {
    raw: { width, height, channels: 3 },
  })
    .resize(target.width, target.height, { kernel: 'lanczos3' })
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
 * @returns {Float32Array}
 */
function planes(pixels, size) {
  const out = new Float32Array(3 * size * size)
  const plane = size * size

  for (let index = 0; index < plane; index += 1) {
    for (let channel = 0; channel < 3; channel += 1) {
      const value = (pixels[index * 3 + channel] ?? 0) / 255
      out[channel * plane + index] =
        (value - (IMAGENET_MEAN[channel] ?? 0)) / (IMAGENET_STD[channel] ?? 1)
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
 * @param {import('../onnx/worker-core.mjs').WorkerCore} core
 * @param {DepthRequest} request
 * @returns {Promise<import('../onnx/worker-core.mjs').WorkerReply>}
 */
async function inferDepth(core, request) {
  const size = request.size ?? 518
  const multipleOf = request.multipleOf ?? 14
  const pixels = await prepare(
    new Uint8Array(request.data),
    request.width,
    request.height,
    size,
    multipleOf,
  )

  const { value } = await core.run({
    modelPath: request.modelPath,
    models: [request.modelPath],
    execute: async (sessions) => {
      const [model] = sessions

      if (!model) {
        throw new Error('Depth session is missing')
      }

      const inputName = model.session.inputNames[0]
      const outputName = model.session.outputNames[0]

      if (inputName === undefined || outputName === undefined) {
        throw new Error('Depth model has no input or output')
      }

      const tensor = toTensor(planes(pixels, size), [1, 3, size, size])
      const outputs = await model.session.run({ [inputName]: tensor })
      const first = outputs[outputName]

      if (!first) {
        throw new Error('Depth model returned no output')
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
