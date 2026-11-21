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
 * @param {PixelBuffer} input
 * @returns {import('onnxruntime-node').Tensor}
 */
function toTensor(input) {
  const plane = input.width * input.height
  const data = new Float32Array(plane * 3)

  for (let index = 0; index < plane; index += 1) {
    const base = index * input.channels

    data[index] = (input.data[base] ?? 0) / 255
    data[plane + index] = (input.data[base + 1] ?? 0) / 255
    data[plane * 2 + index] = (input.data[base + 2] ?? 0) / 255
  }

  return new ort.Tensor('float32', data, [1, 3, input.height, input.width])
}

/**
 * @param {import('onnxruntime-node').Tensor} tensor
 * @returns {{ width: number, height: number }}
 */
function tensorShape(tensor) {
  const [batch, channels, height, width] = tensor.dims

  if (batch !== 1 || channels !== 3 || height === undefined || width === undefined) {
    throw new Error('Upscale model returned an unexpected tensor shape')
  }

  return { width, height }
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
 * @param {{ width: number, height: number }} shape
 * @param {number} channels
 * @param {Uint8ClampedArray | null} alpha
 * @returns {PixelBuffer}
 */
function composeBuffer(data, shape, channels, alpha) {
  const plane = shape.width * shape.height
  const pixels = new Uint8ClampedArray(plane * channels)

  for (let index = 0; index < plane; index += 1) {
    const target = index * channels

    pixels[target] = clampByte(data[index] ?? 0)
    pixels[target + 1] = clampByte(data[plane + index] ?? 0)
    pixels[target + 2] = clampByte(data[plane * 2 + index] ?? 0)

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
    .resize(width, height, { kernel: 'cubic' })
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

  const outputs = await modelState.session.run({ [inputName]: toTensor(input) })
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
