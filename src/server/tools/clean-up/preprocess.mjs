// @ts-check
import * as ort from 'onnxruntime-node'

const SIDE = 512

/**
 * @typedef {object} CleanUpRequest
 * @property {number} [id]
 * @property {string} modelPath
 * @property {number} [idleMs]
 * @property {'migan'|'lama'} kind
 * @property {number} width
 * @property {number} height
 * @property {ArrayBuffer} data
 * @property {ArrayBuffer} [mask]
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
 * @param {Uint8ClampedArray} image
 * @param {number} plane
 * @returns {Float32Array}
 */
function imagePlanes(image, plane) {
  const out = new Float32Array(plane * 3)

  for (let index = 0; index < plane; index += 1) {
    out[index] = (image[index * 3] ?? 0) / 255
    out[plane + index] = (image[index * 3 + 1] ?? 0) / 255
    out[plane * 2 + index] = (image[index * 3 + 2] ?? 0) / 255
  }

  return out
}

/**
 * Planes in [-1, 1] for RGB plus a binary mask. The Picsart AI Research card
 * documents the export input as 1x4x512x512, image plus mask, so the mask is
 * the fourth channel: https://github.com/Picsart-AI-Research/MI-GAN
 * @param {Uint8ClampedArray} image
 * @param {Uint8ClampedArray} mask
 * @param {number} plane
 * @returns {Float32Array}
 */
function miganPlanes(image, mask, plane) {
  const out = new Float32Array(plane * 4)

  for (let index = 0; index < plane; index += 1) {
    out[index] = (image[index * 3] ?? 0) / 127.5 - 1
    out[plane + index] = (image[index * 3 + 1] ?? 0) / 127.5 - 1
    out[plane * 2 + index] = (image[index * 3 + 2] ?? 0) / 127.5 - 1
    out[plane * 3 + index] = (mask[index] ?? 0) > 127 ? 1 : 0
  }

  return out
}

/**
 * @param {Uint8ClampedArray} mask
 * @returns {Float32Array}
 */
function maskPlane(mask) {
  const out = new Float32Array(mask.length)

  for (let index = 0; index < mask.length; index += 1) {
    out[index] = (mask[index] ?? 0) > 127 ? 1 : 0
  }

  return out
}

/**
 * @param {import('onnxruntime-node').Tensor} output
 * @returns {{ data: Float32Array, width: number, height: number }}
 */
function readOutput(output) {
  if (!(output.data instanceof Float32Array)) {
    throw new Error('Clean up model returned no float tensor')
  }

  const dims = output.dims
  const height = dims[dims.length - 2]
  const width = dims[dims.length - 1]

  if (typeof width !== 'number' || typeof height !== 'number') {
    throw new Error('Clean up model returned a bad shape')
  }

  return { data: output.data, width, height }
}

/**
 * Maps the model range to bytes. Inpaint exports use [-1, 1], [0, 1] or [0, 255].
 * @param {Float32Array} data
 * @returns {{ offset: number, scale: number }}
 */
function outputRange(data) {
  let min = Infinity
  let max = -Infinity

  for (let index = 0; index < data.length; index += 1) {
    const value = data[index] ?? 0

    if (value < min) min = value
    if (value > max) max = value
  }

  if (min < -0.1) return { offset: 1, scale: 127.5 }
  if (max <= 1.5) return { offset: 0, scale: 255 }

  return { offset: 0, scale: 1 }
}

/**
 * @param {CleanUpRequest} request
 * @param {import('../onnx/worker-core.mjs').ModelSession} model
 * @returns {Promise<Uint8ClampedArray>}
 */
async function infer(request, model) {
  const plane = SIDE * SIDE
  const image = new Uint8ClampedArray(request.data)
  const mask =
    request.mask === undefined ? new Uint8ClampedArray(plane) : new Uint8ClampedArray(request.mask)
  const outputName = model.session.outputNames[0]

  if (!outputName) {
    throw new Error('Clean up model has no output name')
  }

  /** @type {Record<string, import('onnxruntime-node').Tensor>} */
  const feeds = {}

  if (request.kind === 'migan') {
    // The MI-GAN ONNX export takes one tensor, 1x4x512x512: RGB then mask.
    // https://github.com/Picsart-AI-Research/MI-GAN
    const inputName = model.session.inputNames[0]

    if (!inputName) {
      throw new Error('Clean up model has no input name')
    }

    feeds[inputName] = toTensor(miganPlanes(image, mask, plane), [1, 4, SIDE, SIDE])
  } else {
    const inputNames = model.session.inputNames
    const imageName = inputNames.find((name) => {
      return !name.toLowerCase().includes('mask')
    })
    const maskName = inputNames.find((name) => {
      return name.toLowerCase().includes('mask')
    })

    if (!imageName || !maskName) {
      throw new Error('Clean up model needs image and mask inputs')
    }

    feeds[imageName] = toTensor(imagePlanes(image, plane), [1, 3, SIDE, SIDE])
    feeds[maskName] = toTensor(maskPlane(mask), [1, 1, SIDE, SIDE])
  }

  const outputs = await model.session.run(feeds)
  const output = outputs[outputName]

  if (!(output instanceof ort.Tensor)) {
    throw new Error('Clean up model returned no tensor')
  }

  const { data, width, height } = readOutput(output)
  const range = outputRange(data)
  const pixels = new Uint8ClampedArray(width * height * 3)

  for (let index = 0; index < width * height; index += 1) {
    pixels[index * 3] = Math.round(((data[index] ?? 0) + range.offset) * range.scale)
    pixels[index * 3 + 1] = Math.round(
      ((data[width * height + index] ?? 0) + range.offset) * range.scale,
    )
    pixels[index * 3 + 2] = Math.round(
      ((data[width * height * 2 + index] ?? 0) + range.offset) * range.scale,
    )
  }

  return pixels
}

/**
 * @param {import('../onnx/worker-core.mjs').WorkerCore} core
 * @param {unknown} message
 * @returns {Promise<import('../onnx/worker-core.mjs').WorkerReply>}
 */
export async function handle(core, message) {
  const request = /** @type {CleanUpRequest} */ (message)

  if (request.kind !== 'migan' && request.kind !== 'lama') {
    throw new Error(`Unknown clean up engine ${String(request.kind)}`)
  }

  if (request.width !== SIDE || request.height !== SIDE) {
    throw new Error('Clean up models take a 512 square')
  }

  core.clearIdle()

  try {
    const { value } = await core.run({
      modelPath: request.modelPath,
      models: [request.modelPath],
      execute: (sessions) => {
        const [model] = sessions

        if (!model) {
          throw new Error('Clean up session is missing')
        }

        return infer(request, model)
      },
    })

    const pixels = /** @type {Uint8ClampedArray} */ (value)
    const data = /** @type {ArrayBuffer} */ (pixels.buffer)

    return {
      result: {
        type: 'result',
        id: request.id,
        width: SIDE,
        height: SIDE,
        channels: 3,
        dtype: 'u8',
        data,
      },
      transfer: [data],
    }
  } finally {
    core.armIdle(request.idleMs)
  }
}
