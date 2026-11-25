// @ts-check
import * as ort from 'onnxruntime-node'
import sharp from 'sharp'

/**
 * @typedef {object} UpscaleRequest
 * @property {number} [id]
 * @property {number} width
 * @property {number} height
 * @property {number} channels
 * @property {ArrayBuffer} data
 * @property {number} scale
 * @property {string} modelPath
 * @property {number} [idleMs]
 */

/**
 * @typedef {object} PixelBuffer
 * @property {number} width
 * @property {number} height
 * @property {number} channels
 * @property {Uint8ClampedArray} data
 */

export const MODEL_SCALE = 4

/**
 * @returns {string[]}
 */
export function executionProviders() {
  if (process.platform === 'win32') {
    return ['dml']
  }

  return []
}

/**
 * @param {UpscaleRequest} message
 * @returns {PixelBuffer}
 */
function preprocess(message) {
  return {
    width: message.width,
    height: message.height,
    channels: message.channels,
    data: new Uint8ClampedArray(message.data),
  }
}

/**
 * Reads the channel position from the session metadata, not from a guess.
 * @param {import('onnxruntime-node').InferenceSession} session
 * @param {'input' | 'output'} kind
 * @returns {'nchw' | 'nhwc'}
 */
function tensorLayout(session, kind) {
  const metadata = kind === 'input' ? session.inputMetadata?.[0] : session.outputMetadata?.[0]
  const shape = metadata && metadata.isTensor ? metadata.shape : []

  if (shape[1] === 3) {
    return 'nchw'
  }

  if (shape[3] === 3) {
    return 'nhwc'
  }

  return 'nchw'
}

/**
 * Input stays 0..1 unless the model card says otherwise.
 * The RealPLKSR card uses 0..1. Unverified against a live session.
 * @param {PixelBuffer} input
 * @param {'nchw' | 'nhwc'} layout
 * @returns {import('onnxruntime-node').Tensor}
 */
function toTensor(input, layout) {
  const plane = input.width * input.height
  const data = new Float32Array(plane * 3)

  for (let index = 0; index < plane; index += 1) {
    const base = index * input.channels
    const red = (input.data[base] ?? 0) / 255
    const green = (input.data[base + 1] ?? 0) / 255
    const blue = (input.data[base + 2] ?? 0) / 255

    if (layout === 'nhwc') {
      data[index * 3] = red
      data[index * 3 + 1] = green
      data[index * 3 + 2] = blue
    } else {
      data[index] = red
      data[plane + index] = green
      data[plane * 2 + index] = blue
    }
  }

  const dims =
    layout === 'nhwc' ? [1, input.height, input.width, 3] : [1, 3, input.height, input.width]

  return new ort.Tensor('float32', data, dims)
}

/**
 * @param {import('onnxruntime-node').Tensor} tensor
 * @returns {{ width: number, height: number, layout: 'nchw' | 'nhwc' }}
 */
function tensorShape(tensor) {
  const dims = tensor.dims
  const first = dims[0]
  const second = dims[1]
  const third = dims[2]
  const fourth = dims[3]

  if (dims.length !== 4 || first !== 1) {
    throw new Error('Upscale model returned an unexpected tensor shape')
  }

  if (second === 3 && typeof third === 'number' && typeof fourth === 'number') {
    return { width: fourth, height: third, layout: 'nchw' }
  }

  if (fourth === 3 && typeof second === 'number' && typeof third === 'number') {
    return { width: third, height: second, layout: 'nhwc' }
  }

  throw new Error('Upscale model returned an unexpected tensor shape')
}

/**
 * @param {number} value
 * @returns {number}
 */
function clampByte(value) {
  return Math.max(0, Math.min(255, Math.round(value * 255)))
}

/**
 * @param {PixelBuffer} input
 * @param {number} width
 * @param {number} height
 * @returns {Promise<Uint8ClampedArray>}
 */
async function resizeAlpha(input, width, height) {
  const alpha = new Uint8ClampedArray(input.width * input.height)

  for (let index = 0; index < alpha.length; index += 1) {
    alpha[index] = input.data[index * input.channels + 3] ?? 255
  }

  const resized = await sharp(alpha, {
    raw: { width: input.width, height: input.height, channels: 1 },
  })
    .resize(width, height, { kernel: 'cubic' })
    .raw()
    .toBuffer()

  return new Uint8ClampedArray(resized)
}

/**
 * @param {Float32Array} data
 * @param {{ width: number, height: number, layout: 'nchw' | 'nhwc' }} shape
 * @param {number} channels
 * @param {Uint8ClampedArray | null} alpha
 * @returns {PixelBuffer}
 */
function composeBuffer(data, shape, channels, alpha) {
  const plane = shape.width * shape.height
  const pixels = new Uint8ClampedArray(plane * channels)

  for (let index = 0; index < plane; index += 1) {
    const target = index * channels

    if (shape.layout === 'nhwc') {
      pixels[target] = clampByte(data[index * 3] ?? 0)
      pixels[target + 1] = clampByte(data[index * 3 + 1] ?? 0)
      pixels[target + 2] = clampByte(data[index * 3 + 2] ?? 0)
    } else {
      pixels[target] = clampByte(data[index] ?? 0)
      pixels[target + 1] = clampByte(data[plane + index] ?? 0)
      pixels[target + 2] = clampByte(data[plane * 2 + index] ?? 0)
    }

    if (channels === 4) {
      pixels[target + 3] = alpha?.[index] ?? 255
    }
  }

  return { width: shape.width, height: shape.height, channels, data: pixels }
}

/**
 * @param {PixelBuffer} input
 * @param {number} width
 * @param {number} height
 * @returns {Promise<PixelBuffer>}
 */
async function resizeBuffer(input, width, height) {
  const resized = await sharp(Buffer.from(input.data), {
    raw: {
      width: input.width,
      height: input.height,
      channels: /** @type {1 | 2 | 3 | 4} */ (input.channels),
    },
  })
    // 2x is the 4x model output downscaled with Lanczos.
    .resize(width, height, { kernel: 'lanczos3' })
    .raw()
    .toBuffer({ resolveWithObject: true })

  return {
    width: resized.info.width,
    height: resized.info.height,
    channels: input.channels,
    data: new Uint8ClampedArray(resized.data),
  }
}

/**
 * @param {PixelBuffer} input
 * @param {import('../onnx/worker-core.mjs').ModelSession} modelState
 * @returns {Promise<PixelBuffer>}
 */
async function inferTile(input, modelState) {
  const inputName = modelState.session.inputNames[0]
  const outputName = modelState.session.outputNames[0]

  if (!inputName || !outputName) {
    throw new Error('Upscale model has no input or output name')
  }

  const inputLayout = tensorLayout(modelState.session, 'input')
  const outputs = await modelState.session.run({ [inputName]: toTensor(input, inputLayout) })
  const output = outputs[outputName]

  if (!(output instanceof ort.Tensor) || !(output.data instanceof Float32Array)) {
    throw new Error('Upscale model returned no float tensor')
  }

  const shape = tensorShape(output)

  if (shape.width !== input.width * MODEL_SCALE || shape.height !== input.height * MODEL_SCALE) {
    throw new Error('Upscale model is not a 4x model')
  }

  const alpha = input.channels === 4 ? await resizeAlpha(input, shape.width, shape.height) : null

  return composeBuffer(output.data, shape, input.channels, alpha)
}

/**
 * @param {import('../onnx/worker-core.mjs').WorkerCore} core
 * @param {UpscaleRequest} message
 * @param {PixelBuffer} input
 * @returns {Promise<PixelBuffer>}
 */
async function runTile(core, message, input) {
  core.clearIdle()

  try {
    const { value } = await core.run({
      modelPath: message.modelPath,
      models: [message.modelPath],
      execute: (sessions) => {
        const [model] = sessions

        if (!model) {
          throw new Error('Upscale session is missing')
        }

        return inferTile(input, model)
      },
    })
    const output = /** @type {PixelBuffer} */ (value)

    if (message.scale === MODEL_SCALE) return output

    return resizeBuffer(output, input.width * message.scale, input.height * message.scale)
  } finally {
    core.armIdle(message.idleMs)
  }
}

/**
 * @param {import('../onnx/worker-core.mjs').WorkerCore} core
 * @param {unknown} message
 * @returns {Promise<import('../onnx/worker-core.mjs').WorkerReply>}
 */
export async function handle(core, message) {
  const request = /** @type {UpscaleRequest} */ (message)
  const input = preprocess(request)
  const output = await runTile(core, request, input)
  const data = /** @type {ArrayBuffer} */ (output.data.buffer)

  return {
    result: {
      type: 'result',
      id: request.id,
      width: output.width,
      height: output.height,
      channels: output.channels,
      data,
    },
    transfer: [data],
  }
}
