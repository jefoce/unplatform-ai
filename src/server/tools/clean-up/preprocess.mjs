// @ts-check
import * as ort from 'onnxruntime-node'

import { toTensor } from '../onnx/tensors.mjs'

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

/**
 * @typedef {object} InputInfo
 * @property {string} name
 * @property {number} channels
 * @property {'nchw' | 'nhwc'} layout
 * @property {'float32' | 'uint8'} dtype
 */

/**
 * @typedef {{ isTensor: false } | { isTensor: true, type: string, shape: readonly (number | string)[] }} InputMetadata
 */

/**
 * @param {InputMetadata | undefined} metadata
 * @returns {readonly (number | string)[]}
 */
function inputShape(metadata) {
  return metadata?.isTensor ? metadata.shape : []
}

/**
 * @param {InputMetadata | undefined} metadata
 * @returns {'float32' | 'uint8'}
 */
function inputDtype(metadata) {
  return metadata?.isTensor && metadata.type === 'uint8' ? 'uint8' : 'float32'
}

/**
 * @param {readonly (number | string)[]} shape
 * @returns {'nchw' | 'nhwc'}
 */
function inputLayout(shape) {
  const second = shape[1]
  const fourth = shape[3]

  return typeof fourth === 'number' && typeof second !== 'number' ? 'nhwc' : 'nchw'
}

/**
 * @param {'nchw' | 'nhwc'} layout
 * @param {readonly (number | string)[]} shape
 * @returns {number}
 */
function inputChannels(layout, shape) {
  const declared = layout === 'nchw' ? shape[1] : shape[3]

  return typeof declared === 'number' && declared > 0 ? declared : 3
}

/**
 * Reads name, channel count, layout and dtype from the session metadata.
 * @param {import('../onnx/worker-core.mjs').ModelSession} model
 * @returns {InputInfo[]}
 */
function inputInfos(model) {
  return model.session.inputNames.map((name, index) => {
    const metadata = model.session.inputMetadata?.[index]
    const shape = inputShape(metadata)
    const layout = inputLayout(shape)

    return {
      name,
      channels: inputChannels(layout, shape),
      layout,
      dtype: inputDtype(metadata),
    }
  })
}

/**
 * @param {'nchw' | 'nhwc'} layout
 * @param {number} channels
 * @returns {[number, number, number, number]}
 */
function inputDims(layout, channels) {
  return layout === 'nhwc' ? [1, SIDE, SIDE, channels] : [1, channels, SIDE, SIDE]
}

/**
 * @param {Float32Array | Uint8Array} data
 * @param {number} index
 * @param {number} channel
 * @param {number} plane
 * @param {number} channels
 * @param {'nchw' | 'nhwc'} layout
 * @param {number} value
 */
function putPixel(data, index, channel, plane, channels, layout, value) {
  if (layout === 'nhwc') {
    data[index * channels + channel] = value

    return
  }

  data[plane * channel + index] = value
}

/**
 * @param {Uint8ClampedArray} image
 * @param {number} index
 * @param {number} channel
 * @param {'float32' | 'uint8'} dtype
 * @returns {number}
 */
function pixelChannel(image, index, channel, dtype) {
  const byte = image[index * 3 + channel] ?? 0

  return dtype === 'uint8' ? byte : byte / 255
}

/**
 * @param {Uint8ClampedArray} mask
 * @param {number} index
 * @param {'float32' | 'uint8'} dtype
 * @param {boolean} isZeroHole
 * @returns {number}
 */
function maskValue(mask, index, dtype, isZeroHole) {
  const hit = (mask[index] ?? 0) > 127
  const filled = isZeroHole ? !hit : hit

  if (!filled) {
    return 0
  }

  return dtype === 'uint8' ? 255 : 1
}

/**
 * Image planes: 0..1 for float models, raw bytes for uint8 models.
 * @param {Uint8ClampedArray} image
 * @param {number} plane
 * @param {InputInfo} info
 * @returns {Float32Array | Uint8Array}
 */
function imageData(image, plane, info) {
  const data = info.dtype === 'uint8' ? new Uint8Array(plane * 3) : new Float32Array(plane * 3)

  for (let index = 0; index < plane; index += 1) {
    for (let channel = 0; channel < 3; channel += 1) {
      const value = pixelChannel(image, index, channel, info.dtype)

      putPixel(data, index, channel, plane, 3, info.layout, value)
    }
  }

  return data
}

/**
 * Mask plane: 0..1 for float models, 0 or 255 for uint8 models.
 * MI-GAN keys the hole on a 0 byte, the engine mask uses 255 for the hole.
 * @param {Uint8ClampedArray} mask
 * @param {number} plane
 * @param {InputInfo} info
 * @param {boolean} isZeroHole
 * @returns {Float32Array | Uint8Array}
 */
function maskData(mask, plane, info, isZeroHole) {
  const data = info.dtype === 'uint8' ? new Uint8Array(plane) : new Float32Array(plane)

  for (let index = 0; index < plane; index += 1) {
    const value = maskValue(mask, index, info.dtype, isZeroHole)

    putPixel(data, index, 0, plane, 1, info.layout, value)
  }

  return data
}

/**
 * One 4-channel input: RGB then the mask in the same tensor.
 * @param {Uint8ClampedArray} image
 * @param {Uint8ClampedArray} mask
 * @param {number} plane
 * @param {InputInfo} info
 * @param {boolean} isZeroHole
 * @returns {Float32Array | Uint8Array}
 */
function stackedData(image, mask, plane, info, isZeroHole) {
  const data = info.dtype === 'uint8' ? new Uint8Array(plane * 4) : new Float32Array(plane * 4)

  for (let index = 0; index < plane; index += 1) {
    for (let channel = 0; channel < 3; channel += 1) {
      const value = pixelChannel(image, index, channel, info.dtype)

      putPixel(data, index, channel, plane, 4, info.layout, value)
    }

    const value = maskValue(mask, index, info.dtype, isZeroHole)

    putPixel(data, index, 3, plane, 4, info.layout, value)
  }

  return data
}

/**
 * @param {import('onnxruntime-node').Tensor} output
 * @returns {Uint8ClampedArray}
 */
function readOutput(output) {
  const data = output.data
  const dims = output.dims
  const height = dims[dims.length - 2]
  const width = dims[dims.length - 1]

  if (typeof width !== 'number' || typeof height !== 'number') {
    throw new Error('Clean up model returned a bad shape')
  }

  const isBytes = data instanceof Uint8Array
  const isNchw = dims[dims.length - 3] === 3
  const plane = width * height
  const range = isBytes
    ? { offset: 0, scale: 1 }
    : outputRange(/** @type {ArrayLike<number>} */ (data))
  const pixels = new Uint8ClampedArray(plane * 3)

  for (let index = 0; index < plane; index += 1) {
    for (let channel = 0; channel < 3; channel += 1) {
      const at = isNchw ? plane * channel + index : index * 3 + channel
      const value = data[at] ?? 0

      pixels[index * 3 + channel] = Math.round((Number(value) + range.offset) * range.scale)
    }
  }

  return pixels
}

/**
 * Maps the model range to bytes. Inpaint exports use [-1, 1], [0, 1] or [0, 255].
 * @param {ArrayLike<number>} data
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
 * @param {InputInfo} info
 * @param {{ image: Uint8ClampedArray, mask: Uint8ClampedArray, plane: number, isZeroHole: boolean }} params
 * @returns {import('onnxruntime-node').Tensor}
 */
function inputTensor(info, params) {
  const { image, mask, plane, isZeroHole } = params

  if (info.channels === 4) {
    return toTensor(stackedData(image, mask, plane, info, isZeroHole), inputDims(info.layout, 4))
  }

  if (info.channels === 1) {
    return toTensor(maskData(mask, plane, info, isZeroHole), inputDims(info.layout, 1))
  }

  return toTensor(imageData(image, plane, info), inputDims(info.layout, 3))
}

/**
 * @param {InputInfo} info
 * @param {{ image: Uint8ClampedArray, mask: Uint8ClampedArray, plane: number, isZeroHole: boolean }} params
 * @returns {import('onnxruntime-node').Tensor}
 */
function multiInputTensor(info, params) {
  const { image, mask, plane, isZeroHole } = params

  if (info.channels === 1) {
    return toTensor(maskData(mask, plane, info, isZeroHole), inputDims(info.layout, 1))
  }

  return toTensor(imageData(image, plane, info), inputDims(info.layout, 3))
}

/**
 * @param {{ infos: InputInfo[], image: Uint8ClampedArray, mask: Uint8ClampedArray, plane: number, isZeroHole: boolean }} params
 * @returns {Record<string, import('onnxruntime-node').Tensor>}
 */
function buildFeeds(params) {
  const { infos, image, mask, plane, isZeroHole } = params
  /** @type {Record<string, import('onnxruntime-node').Tensor>} */
  const feeds = {}

  if (infos.length === 1) {
    const [info] = infos

    if (!info) {
      throw new Error('Clean up model has no input name')
    }

    feeds[info.name] = inputTensor(info, { image, mask, plane, isZeroHole })

    return feeds
  }

  for (const info of infos) {
    feeds[info.name] = multiInputTensor(info, { image, mask, plane, isZeroHole })
  }

  return feeds
}

/**
 * Feeds exactly the inputs the session declares, in its declared dtype.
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
  const infos = inputInfos(model)
  const isZeroHole = request.kind === 'migan'

  if (!outputName) {
    throw new Error('Clean up model has no output name')
  }

  const feeds = buildFeeds({ infos, image, mask, plane, isZeroHole })
  const outputs = await model.session.run(feeds)
  const output = outputs[outputName]

  if (!(output instanceof ort.Tensor)) {
    throw new Error('Clean up model returned no tensor')
  }

  return readOutput(output)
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
    const { value, epUsed } = await core.run({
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
        epUsed,
      },
      transfer: [data],
    }
  } finally {
    core.armIdle(request.idleMs)
  }
}
