// @ts-check
import * as ort from 'onnxruntime-node'

import { modelInputSize } from '../onnx/session.mjs'
import { toTensor } from '../onnx/tensors.mjs'
import { greenFrameBytes } from './green-frame.mjs'
import { inputTensorData, maskFromTensor } from './input-tensor.mjs'

const MIN_MASK_MAX = 0.01

/**
 * @typedef {object} DescribeRequest
 * @property {'describe'} type
 * @property {number} id
 * @property {string} modelPath
 * @property {number} fallbackSide
 * @property {number} [idleMs]
 */

/**
 * @typedef {object} MaskRequest
 * @property {'mask'} type
 * @property {number} id
 * @property {string} modelPath
 * @property {number} width
 * @property {number} height
 * @property {number} channels
 * @property {ArrayBuffer} [data]
 * @property {string} [inputKey]
 * @property {boolean} [reuse]
 * @property {'half' | 'imagenet'} normalization
 * @property {number} [idleMs]
 */

/**
 * @typedef {object} MaskResult
 * @property {number} width
 * @property {number} height
 * @property {ArrayBuffer} data
 * @property {boolean} isUsable
 */

/**
 * @typedef {object} MaskFrame
 * @property {number} width
 * @property {number} height
 * @property {number} channels
 * @property {ArrayBuffer} data
 */

/**
 * @typedef {object} ContentBox
 * @property {number} width
 * @property {number} height
 * @property {number} left
 * @property {number} top
 */

/**
 * @typedef {object} GreenComposite
 * @property {'soft' | 'hard'} edge
 * @property {keyof import('sharp').KernelEnum} kernel
 * @property {readonly [number, number, number]} green
 * @property {number} alphaMin
 * @property {number} hardThreshold
 */

/**
 * @typedef {object} MaskBatchRequest
 * @property {'maskBatch'} type
 * @property {number} id
 * @property {string} modelPath
 * @property {MaskFrame[]} frames
 * @property {MaskFrame[]} [originals]
 * @property {(ContentBox | null)[]} [contents]
 * @property {GreenComposite} [composite]
 * @property {'half' | 'imagenet'} normalization
 * @property {number} [idleMs]
 */

/**
 * @returns {string[]}
 */

/**
 * NCHW float32 input for the model.
 * u2net trains on ImageNet statistics and ISNet expects RGB centered at 0.5.
 * @param {{ width: number, height: number, channels: number, data: ArrayBuffer, normalization: 'half' | 'imagenet' }} input
 * @returns {import('onnxruntime-node').Tensor}
 */
function maskTensor(input) {
  return toTensor(inputTensorData(input), [1, 3, input.height, input.width])
}

/**
 * @param {import('onnxruntime-node').Tensor} tensor
 * @param {Float32Array} data
 * @returns {{ width: number, height: number }}
 */
function maskShape(tensor, data) {
  const dims = Array.from(tensor.dims)

  if (dims.length !== 4) {
    throw new Error(`The matting model returned ${dims.length} dimensions`)
  }

  const height = dims[2] ?? 0
  const width = dims[3] ?? 0

  if (!(width > 0 && height > 0) || width * height !== data.length) {
    throw new Error(`The matting model returned a ${width}x${height} mask`)
  }

  return { width, height }
}

/**
 * A real subject reaches well above one percent.
 * CoreML can return a flat mask without an error, so this triggers the cpu retry.
 * @param {Float32Array} data
 * @returns {boolean}
 */
function maskIsUsable(data) {
  let max = Number.NEGATIVE_INFINITY

  for (const value of data) {
    if (!Number.isFinite(value)) {
      return false
    }

    if (value > max) {
      max = value
    }
  }

  return max >= MIN_MASK_MAX
}

const TENSOR_MISSING_CODE = 'tensor-missing'

/**
 * @param {string} code
 * @param {string} message
 * @returns {Error & { code: string }}
 */
function codedError(code, message) {
  const error = /** @type {Error & { code: string }} */ (new Error(message))

  error.code = code

  return error
}

/**
 * @param {import('../onnx/worker-core.mjs').WorkerCore} core
 * @param {MaskRequest} message
 * @param {import('../onnx/worker-core.mjs').ModelSession} modelState
 * @returns {Promise<MaskResult>}
 */
async function inferMask(core, message, modelState) {
  const inputName = modelState.session.inputNames[0]

  if (!inputName) {
    throw new Error('The matting model has no input')
  }

  const key = message.inputKey ?? ''
  const isReused = key !== '' && core.hasTensor(key)

  if (message.reuse && !isReused) {
    throw codedError(TENSOR_MISSING_CODE, 'The cached matting tensor is gone')
  }

  const tensor = core.tensor(key, () => {
    if (!message.data) {
      throw new Error('The matting request sent no pixels')
    }

    return maskTensor(/** @type {MaskRequest & { data: ArrayBuffer }} */ ({ ...message }))
  })

  const outputs = await modelState.session.run({ [inputName]: tensor })
  const output = Object.values(outputs)[0]

  if (!(output instanceof ort.Tensor) || !(output.data instanceof Float32Array)) {
    throw new Error('The matting model returned no float mask')
  }

  const data = output.data
  const { width, height } = maskShape(output, data)
  const mask = maskFromTensor(data)

  return {
    width,
    height,
    data: /** @type {ArrayBuffer} */ (mask.buffer),
    isUsable: maskIsUsable(mask),
  }
}

/**
 * @param {import('../onnx/worker-core.mjs').WorkerCore} core
 * @param {MaskRequest} message
 * @returns {Promise<import('../onnx/worker-core.mjs').WorkerReply>}
 */
export async function runMask(core, message) {
  core.clearIdle()

  try {
    const { value, epUsed } = await core.run({
      modelPath: message.modelPath,
      models: [message.modelPath],
      job: { frameCount: 1 },
      execute: (sessions) => {
        const [model] = sessions

        if (!model) {
          throw new Error('Matting session is missing')
        }

        return inferMask(core, message, model)
      },
      isUsable: (result) => {
        return /** @type {MaskResult} */ (result).isUsable
      },
    })
    const mask = /** @type {MaskResult} */ (value)

    return {
      result: {
        type: 'result',
        id: message.id,
        width: mask.width,
        height: mask.height,
        data: mask.data,
        epUsed,
      },
      transfer: [mask.data],
    }
  } finally {
    core.armIdle(message.idleMs)
  }
}

/**
 * Runs one batch of frames on one open session.
 * @param {import('../onnx/worker-core.mjs').ModelSession} model
 * @param {MaskBatchRequest} message
 * @returns {Promise<MaskResult[]>}
 */
async function inferMaskBatch(model, message) {
  const inputName = model.session.inputNames[0]

  if (!inputName) {
    throw new Error('The matting model has no input')
  }

  const masks = []

  for (const frame of message.frames) {
    const tensor = maskTensor({ ...frame, normalization: message.normalization })
    const outputs = await model.session.run({ [inputName]: tensor })
    const output = Object.values(outputs)[0]

    if (!(output instanceof ort.Tensor) || !(output.data instanceof Float32Array)) {
      throw new Error('The matting model returned no float mask')
    }

    const data = output.data
    const { width, height } = maskShape(output, data)
    const mask = maskFromTensor(data)

    masks.push({
      width,
      height,
      data: /** @type {ArrayBuffer} */ (mask.buffer),
      isUsable: maskIsUsable(mask),
    })
  }

  return masks
}

/**
 * @param {MaskBatchRequest} message
 * @param {MaskResult[]} masks
 * @returns {Promise<ArrayBuffer[] | null>}
 */
async function compositeFrames(message, masks) {
  const { composite, originals } = message

  if (!composite || !originals) {
    return null
  }

  const frames = []

  for (const [index, mask] of masks.entries()) {
    const original = originals[index]

    if (!original) {
      throw new Error('The matting batch returned a mask for an unknown frame')
    }

    frames.push(
      await greenFrameBytes({
        original,
        mask: { width: mask.width, height: mask.height, data: mask.data },
        content: message.contents?.[index] ?? null,
        ...composite,
      }),
    )
  }

  return frames
}

/**
 * @param {import('../onnx/worker-core.mjs').WorkerCore} core
 * @param {MaskBatchRequest} message
 * @returns {Promise<import('../onnx/worker-core.mjs').WorkerReply>}
 */
async function runMaskBatch(core, message) {
  core.clearIdle()

  try {
    const { value, epUsed } = await core.run({
      modelPath: message.modelPath,
      models: [message.modelPath],
      job: { frameCount: message.frames.length },
      execute: (sessions) => {
        const [model] = sessions

        if (!model) {
          throw new Error('Matting session is missing')
        }

        return inferMaskBatch(model, message)
      },
      isUsable: (result) => {
        return /** @type {MaskResult[]} */ (result).every((mask) => {
          return mask.isUsable
        })
      },
    })
    const masks = /** @type {MaskResult[]} */ (value)
    const frames = await compositeFrames(message, masks)

    if (frames) {
      return {
        result: { type: 'maskBatch', id: message.id, frames, epUsed },
        transfer: frames,
      }
    }

    return {
      result: {
        type: 'maskBatch',
        id: message.id,
        masks: masks.map((mask) => {
          return { width: mask.width, height: mask.height, data: mask.data, epUsed }
        }),
        epUsed,
      },
      transfer: masks.map((mask) => {
        return mask.data
      }),
    }
  } finally {
    core.armIdle(message.idleMs)
  }
}

/**
 * @param {import('../onnx/worker-core.mjs').WorkerCore} core
 * @param {DescribeRequest} message
 * @returns {Promise<import('../onnx/worker-core.mjs').WorkerReply>}
 */
async function describeModel(core, message) {
  core.clearIdle()

  try {
    const [model] = await core.init([message.modelPath])

    if (!model) {
      throw new Error('Matting session is missing')
    }

    const size = modelInputSize(model.session, message.fallbackSide)

    return {
      result: {
        type: 'meta',
        id: message.id,
        width: size.width,
        height: size.height,
        epUsed: model.epUsed,
      },
    }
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
  const type = /** @type {{ type?: string }} */ (message).type

  if (type === 'describe') {
    return describeModel(core, /** @type {DescribeRequest} */ (message))
  }

  if (type === 'mask') {
    return runMask(core, /** @type {MaskRequest} */ (message))
  }

  if (type === 'maskBatch') {
    return runMaskBatch(core, /** @type {MaskBatchRequest} */ (message))
  }

  throw new Error(`Unknown matting request ${String(type)}`)
}
