// @ts-check
/**
 * Restore worker. The layouts follow the upstream exports:
 * GFPGAN 1.4 takes a 512 RGB crop in -1..1, NAFNet a 0..1 RGB tile,
 * DDColor a 512 gray RGB frame and returns ab, YuNet returns cls/loc/kps
 * decoded the way opencv_zoo does.
 */
import * as ort from 'onnxruntime-node'

import {
  decodeStride,
  DETECT_STRIDES,
  floatData,
  nonMaximum,
  strideTensor,
} from './face-decode.mjs'

/**
 * @typedef {object} RestoreRequest
 * @property {number} [id]
 * @property {string} modelPath
 * @property {number} [idleMs]
 * @property {string} kind
 * @property {number} width
 * @property {number} height
 * @property {ArrayBuffer} data
 * @property {string} [dtype]
 * @property {number} [size]
 * @property {number} [multipleOf]
 */

/**
 * @param {import('onnxruntime-node').Tensor} output
 * @returns {{ width: number, height: number }}
 */
function spatialSize(output) {
  const dims = output.dims

  return { height: Number(dims[dims.length - 2]), width: Number(dims[dims.length - 1]) }
}

/**
 * @param {Uint8Array | Float32Array} pixels
 * @param {number} width
 * @param {number} height
 * @param {number} mean
 * @param {number} scale
 * @param {number} divisor
 * @returns {Float32Array}
 */
function toChw(pixels, width, height, mean, scale, divisor) {
  const plane = width * height
  const out = new Float32Array(plane * 3)

  for (let index = 0; index < plane; index += 1) {
    for (let channel = 0; channel < 3; channel += 1) {
      out[channel * plane + index] = ((pixels[index * 3 + channel] ?? 0) / divisor - mean) * scale
    }
  }

  return out
}

/**
 * @param {Float32Array} data
 * @param {number} width
 * @param {number} height
 * @param {boolean} signed
 * @returns {Uint8Array}
 */
function chwToBytes(data, width, height, signed) {
  const plane = width * height
  const out = new Uint8Array(plane * 3)

  for (let index = 0; index < plane; index += 1) {
    for (let channel = 0; channel < 3; channel += 1) {
      const value = data[channel * plane + index] ?? 0
      const unit = signed ? (value + 1) / 2 : value

      out[index * 3 + channel] = Math.max(0, Math.min(255, Math.round(unit * 255)))
    }
  }

  return out
}

const YUNET_MEAN = [123, 117, 104]

/**
 * YuNet reads raw 0..255 values with the OpenCV mean removed.
 * The sample feeds BGR, so the RGB channel order swaps the mean.
 * @param {Uint8Array} pixels
 * @param {number} width
 * @param {number} height
 * @returns {Float32Array}
 */
function yunetChw(pixels, width, height) {
  const plane = width * height
  const out = new Float32Array(plane * 3)

  for (let index = 0; index < plane; index += 1) {
    for (let channel = 0; channel < 3; channel += 1) {
      out[channel * plane + index] = (pixels[index * 3 + channel] ?? 0) - (YUNET_MEAN[channel] ?? 0)
    }
  }

  return out
}

/**
 * @param {RestoreRequest} request
 * @param {string} tool
 * @returns {{ size: number, pixels: Uint8Array | Float32Array, divider: number, signed: boolean, mean: number, scale: number }}
 */
function cropInputs(request, tool) {
  const isFloatInput = request.dtype === 'f32'
  const pixels = isFloatInput ? new Float32Array(request.data) : new Uint8Array(request.data)
  const signed = tool === 'gfpgan'

  return {
    size: request.size ?? 512,
    pixels,
    divider: isFloatInput ? 1 : 255,
    signed,
    mean: signed ? 0.5 : 0,
    scale: signed ? 2 : 1,
  }
}

/**
 * @param {{ model: import('../onnx/worker-core.mjs').ModelSession, size: number, pixels: Uint8Array | Float32Array, mean: number, scale: number, divider: number }} params
 * @returns {Promise<{ output: import('onnxruntime-node').Tensor, outputName: readonly string[] }>}
 */
async function runCropModel(params) {
  const { model, size, pixels, mean, scale, divider } = params
  const inputName = model.session.inputNames[0]
  const outputName = model.session.outputNames[0]

  if (inputName === undefined || outputName === undefined) {
    throw new Error('Restore model has no input or output')
  }

  const tensor = new ort.Tensor('float32', toChw(pixels, size, size, mean, scale, divider), [
    1,
    3,
    size,
    size,
  ])
  const outputs = await model.session.run({ [inputName]: tensor })
  const first = outputs[outputName]

  if (!first) {
    throw new Error('Restore model returned no output')
  }

  return { output: first, outputName: model.session.outputNames }
}

/**
 * @param {{ id?: number, width: number, height: number, data: Float32Array, epUsed: string }} params
 * @returns {import('../onnx/worker-core.mjs').WorkerReply}
 */
function planarAbResult(params) {
  const { id, width, height, data, epUsed } = params
  const plane = width * height
  const out = new Float32Array(plane * 2)

  for (let index = 0; index < plane; index += 1) {
    for (let channel = 0; channel < 2; channel += 1) {
      out[index * 2 + channel] = data[channel * plane + index] ?? 0
    }
  }

  const buffer = /** @type {ArrayBuffer} */ (out.buffer)

  return {
    result: {
      type: 'result',
      id,
      width,
      height,
      channels: 2,
      dtype: 'f32',
      data: buffer,
      epUsed,
    },
    transfer: [buffer],
  }
}

/**
 * @param {import('../onnx/worker-core.mjs').WorkerCore} core
 * @param {RestoreRequest} request
 * @param {string} tool
 * @returns {Promise<import('../onnx/worker-core.mjs').WorkerReply>}
 */
async function runCrop(core, request, tool) {
  const inputs = cropInputs(request, tool)

  const { value, epUsed } = await core.run({
    modelPath: request.modelPath,
    models: [request.modelPath],
    execute: async (sessions) => {
      const [model] = sessions

      if (!model) {
        throw new Error('Restore model has no input or output')
      }

      return runCropModel({
        model,
        size: inputs.size,
        pixels: inputs.pixels,
        mean: inputs.mean,
        scale: inputs.scale,
        divider: inputs.divider,
      })
    },
  })

  const result =
    /** @type {{ output: import('onnxruntime-node').Tensor, outputName: readonly string[] }} */ (
      value
    )
  const output = result.output
  const data = floatData(output)
  const { width, height } = spatialSize(output)
  const channels = output.dims.length === 4 ? Number(output.dims[1]) : 3

  if (channels === 2) {
    return planarAbResult({ id: request.id, width, height, data, epUsed })
  }

  const bytes = chwToBytes(data, width, height, inputs.signed)
  const buffer = /** @type {ArrayBuffer} */ (bytes.buffer)

  return {
    result: {
      type: 'result',
      id: request.id,
      width,
      height,
      channels: 3,
      dtype: 'u8',
      data: buffer,
      epUsed,
    },
    transfer: [buffer],
  }
}

/**
 * @param {import('../onnx/worker-core.mjs').WorkerCore} core
 * @param {RestoreRequest} request
 * @returns {Promise<import('../onnx/worker-core.mjs').WorkerReply>}
 */
async function detectFaces(core, request) {
  const pixels = new Uint8Array(request.data)
  const width = request.width
  const height = request.height
  const size = request.size ?? 640

  const { value, epUsed } = await core.run({
    modelPath: request.modelPath,
    models: [request.modelPath],
    execute: async (sessions) => {
      const [model] = sessions
      const inputName = model?.session.inputNames[0]

      if (!model || inputName === undefined) {
        throw new Error('Face detector has no input')
      }

      const tensor = new ort.Tensor('float32', yunetChw(pixels, width, height), [
        1,
        3,
        height,
        width,
      ])
      const outputs = await model.session.run({ [inputName]: tensor })

      return { outputs, names: model.session.outputNames, size }
    },
  })

  const result =
    /** @type {{ outputs: Record<string, import('onnxruntime-node').Tensor>, names: string[] }} */ (
      value
    )
  /** @type {number[][]} */
  const faces = []
  let matched = false

  for (const stride of DETECT_STRIDES) {
    const cls = strideTensor(result.outputs, result.names, 'cls', stride)
    const obj = strideTensor(result.outputs, result.names, 'obj', stride)
    const bbox = strideTensor(result.outputs, result.names, 'bbox', stride)
    const kps = strideTensor(result.outputs, result.names, 'kps', stride)

    if (cls && obj && bbox && kps) {
      matched = true
      faces.push(...decodeStride({ cls, obj, bbox, kps }, stride, width, height))
    }
  }

  if (!matched) {
    throw new Error('Face detector output layout is unknown')
  }

  const kept = nonMaximum(faces)
  const wire = new Float32Array(1 + kept.length * 15)

  wire[0] = kept.length

  kept.forEach((face, index) => {
    wire.set(face, 1 + index * 15)
  })

  const buffer = /** @type {ArrayBuffer} */ (wire.buffer)

  // The flat f32 vector carries the face count in its first value, so a
  // no-face result still reports a positive tensor shape to the client.
  return {
    result: {
      type: 'result',
      id: request.id,
      width: wire.length,
      height: 1,
      channels: 1,
      dtype: 'f32',
      data: buffer,
      epUsed,
    },
    transfer: [buffer],
  }
}

/**
 * @param {import('../onnx/worker-core.mjs').WorkerCore} core
 * @param {unknown} message
 * @returns {Promise<import('../onnx/worker-core.mjs').WorkerReply>}
 */
export async function handle(core, message) {
  const request = /** @type {RestoreRequest} */ (message)

  try {
    if (request.kind === 'yunet') {
      return await detectFaces(core, request)
    }

    return await runCrop(core, request, request.kind)
  } finally {
    core.armIdle(request.idleMs)
  }
}
