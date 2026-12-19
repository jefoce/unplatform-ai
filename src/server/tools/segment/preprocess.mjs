// @ts-check
import { isEmpty } from 'lodash-es'
import * as ort from 'onnxruntime-node'

import { decodeRgb, encodePng, resizeRaw } from '../onnx/image-decode.mjs'

const MODEL_SIDE = 1024
const EMBEDDING_INPUTS = 3

// SAM 2 resizes to a square with bilinear interpolation and no padding.
// See facebookresearch/sam2 sam2/utils/transforms.py SAM2Transforms.
const CHANNEL_MEAN = /** @type {[number, number, number]} */ ([0.485, 0.456, 0.406])
const CHANNEL_STD = /** @type {[number, number, number]} */ ([0.229, 0.224, 0.225])

/**
 * @typedef {object} EmbeddedMap
 * @property {number[]} dims
 * @property {ArrayBuffer} data
 */

/**
 * @typedef {object} EncodeRequest
 * @property {'encode'} type
 * @property {number} id
 * @property {string} encoderPath
 * @property {string} decoderPath
 * @property {string} sourcePath
 * @property {number} maxImagePixels
 * @property {number} [idleMs]
 */

/**
 * @typedef {object} DecodeRequest
 * @property {'decode'} type
 * @property {number} id
 * @property {string} encoderPath
 * @property {string} decoderPath
 * @property {number} pointCount
 * @property {ArrayBuffer} points
 * @property {ArrayBuffer} labels
 * @property {ArrayBuffer} box
 * @property {EmbeddedMap[]} maps
 * @property {number} width
 * @property {number} height
 * @property {number} [idleMs]
 */

/**
 * CoreML rejects the decoder's zero-element input_boxes tensor.
 * Both sessions stay on CPU, or DirectML on Windows.
 * @returns {string[]}
 */

/**
 * @param {import('onnxruntime-node').InferenceSession} session
 * @returns {string[]}
 */
function embeddingNames(session) {
  return session.outputNames
    .filter((name) => {
      return name.startsWith('image_embeddings')
    })
    .sort()
}

/**
 * @param {EncodeRequest} message
 * @param {import('../onnx/worker-core.mjs').ModelSession} modelState
 * @returns {Promise<{ maps: EmbeddedMap[], width: number, height: number }>}
 */
async function inferEncode(message, modelState) {
  const inputName = modelState.session.inputNames[0]

  if (inputName === undefined) {
    throw new Error('The segmentation encoder has no input')
  }

  const decoded = await decodeRgb(message.sourcePath, message.maxImagePixels)
  // Bilinear fill matches torchvision F.interpolate in SAM2Transforms.
  const resized = await resizeRaw(
    decoded.data,
    decoded.width,
    decoded.height,
    3,
    MODEL_SIDE,
    MODEL_SIDE,
    'linear',
    true,
  )
  const plane = MODEL_SIDE * MODEL_SIDE
  const data = new Float32Array(plane * 3)

  for (let y = 0; y < MODEL_SIDE; y += 1) {
    for (let x = 0; x < MODEL_SIDE; x += 1) {
      const source = (y * MODEL_SIDE + x) * 3
      const target = y * MODEL_SIDE + x

      data[target] = ((resized.data[source] ?? 0) / 255 - CHANNEL_MEAN[0]) / CHANNEL_STD[0]
      data[plane + target] =
        ((resized.data[source + 1] ?? 0) / 255 - CHANNEL_MEAN[1]) / CHANNEL_STD[1]
      data[plane * 2 + target] =
        ((resized.data[source + 2] ?? 0) / 255 - CHANNEL_MEAN[2]) / CHANNEL_STD[2]
    }
  }

  const outputs = await modelState.session.run({
    [inputName]: new ort.Tensor('float32', data, [1, 3, MODEL_SIDE, MODEL_SIDE]),
  })
  const names = embeddingNames(modelState.session)

  if (names.length !== EMBEDDING_INPUTS) {
    throw new Error('The segmentation encoder did not return three embeddings')
  }

  const maps = names.map((name) => {
    const tensor = outputs[name]

    if (tensor === undefined) {
      throw new Error(`The segmentation encoder did not return ${name}`)
    }

    const copy = Float32Array.from(/** @type {Float32Array} */ (tensor.data))

    return { dims: Array.from(tensor.dims), data: copy.buffer }
  })

  return { maps, width: decoded.width, height: decoded.height }
}

/**
 * @param {import('../onnx/worker-core.mjs').WorkerCore} core
 * @param {EncodeRequest} message
 * @returns {Promise<import('../onnx/worker-core.mjs').WorkerReply>}
 */
async function runEncode(core, message) {
  const { value, epUsed } = await core.run({
    modelPath: message.encoderPath,
    models: [message.encoderPath, message.decoderPath],
    execute: (sessions) => {
      const [encoder] = sessions

      if (!encoder) {
        throw new Error('Segmentation encoder session is missing')
      }

      return inferEncode(message, encoder)
    },
  })
  const encoded = /** @type {{ maps: EmbeddedMap[], width: number, height: number }} */ (value)

  core.armIdle(message.idleMs)

  return {
    result: {
      type: 'encoded',
      id: message.id,
      maps: encoded.maps,
      width: encoded.width,
      height: encoded.height,
      epUsed,
    },
    transfer: encoded.maps.map((map) => {
      return map.data
    }),
  }
}

/**
 * @param {import('onnxruntime-node').InferenceSession} decoder
 * @param {EmbeddedMap[]} embeddings
 * @returns {Record<string, import('onnxruntime-node').Tensor>}
 */
function embeddingFeed(decoder, embeddings) {
  const names = decoder.inputNames
    .filter((name) => {
      return name.startsWith('image_embeddings')
    })
    .sort()

  if (names.length !== EMBEDDING_INPUTS || embeddings.length !== EMBEDDING_INPUTS) {
    throw new Error('The segmentation decoder needs three embeddings')
  }

  /** @type {Record<string, import('onnxruntime-node').Tensor>} */
  const feed = {}

  names.forEach((name, index) => {
    const map = embeddings[index]

    if (map === undefined) {
      throw new Error('The segmentation decoder embedding is missing')
    }

    feed[name] = new ort.Tensor('float32', new Float32Array(map.data), map.dims)
  })

  return feed
}

/**
 * @param {DecodeRequest} message
 * @param {import('onnxruntime-node').InferenceSession} decoder
 * @param {EmbeddedMap[]} embeddings
 * @returns {Record<string, import('onnxruntime-node').Tensor>}
 */
function promptFeed(message, decoder, embeddings) {
  const pointCount = message.pointCount
  const points = new Float32Array(message.points)
  const labels = new Int32Array(message.labels)
  const box = new Float32Array(message.box)

  if (pointCount < 0 || points.length !== pointCount * 2 || labels.length !== pointCount) {
    throw new Error('The segmentation prompt does not match its points')
  }

  if (!isEmpty(box) && box.length !== 4) {
    throw new Error('The segmentation prompt box needs zero or four values')
  }

  if (pointCount === 0 && box.length !== 4) {
    throw new Error('The segmentation prompt needs a point or a box')
  }

  /** @type {Record<string, import('onnxruntime-node').Tensor>} */
  const feed = {
    input_points: new ort.Tensor('float32', points, [1, 1, pointCount, 2]),
    input_labels: new ort.Tensor(
      'int64',
      BigInt64Array.from(labels, (value) => {
        return BigInt(value)
      }),
      [1, 1, pointCount],
    ),
    input_boxes: new ort.Tensor('float32', box, isEmpty(box) ? [1, 0, 4] : [1, 1, 4]),
  }

  return Object.assign(feed, embeddingFeed(decoder, embeddings))
}

/**
 * @param {Float32Array} scoreData
 * @returns {number}
 */
function bestScoreIndex(scoreData) {
  let best = 0

  for (let index = 1; index < scoreData.length; index += 1) {
    if ((scoreData[index] ?? 0) > (scoreData[best] ?? 0)) {
      best = index
    }
  }

  return best
}

/**
 * @param {import('onnxruntime-node').InferenceSession.ReturnType} outputs
 * @returns {{ score: number, width: number, height: number, data: ArrayBuffer }}
 */
function bestMask(outputs) {
  const masks = /** @type {import('onnxruntime-node').Tensor | undefined} */ (outputs.pred_masks)
  const scores = /** @type {import('onnxruntime-node').Tensor | undefined} */ (outputs.iou_scores)

  if (masks === undefined || scores === undefined) {
    throw new Error('The segmentation decoder did not return masks and scores')
  }

  const dims = Array.from(masks.dims)

  if (dims.length !== 5) {
    throw new Error('The segmentation decoder returned unexpected mask dims')
  }

  const width = dims[4] ?? 0
  const height = dims[3] ?? 0
  const stride = width * height
  const maskData = /** @type {Float32Array} */ (masks.data)
  const scoreData = /** @type {Float32Array} */ (scores.data)
  const best = bestScoreIndex(scoreData)

  const start = best * stride
  const slice = maskData.subarray(start, start + stride)

  if (width <= 0 || height <= 0 || slice.length !== stride) {
    throw new Error('The segmentation decoder returned an empty mask')
  }

  return {
    score: Number(scoreData[best] ?? 0),
    width,
    height,
    data: Float32Array.from(slice).buffer,
  }
}

/**
 * @param {number} value
 * @param {number} max
 * @returns {number}
 */
function clampInt(value, max) {
  return Math.max(0, Math.min(max, value))
}

/**
 * Samples the full mask back to the source frame.
 * @param {{ logits: Float32Array, cropWidth: number, cropHeight: number, width: number, height: number }} params
 * @returns {Uint8ClampedArray}
 */
function thresholdMask(params) {
  const { logits, cropWidth, cropHeight, width, height } = params
  const bytes = new Uint8ClampedArray(width * height)
  const stride = Math.ceil(cropWidth)
  const scaleX = cropWidth / width
  const scaleY = cropHeight / height

  for (let y = 0; y < height; y += 1) {
    const sampleY = (y + 0.5) * scaleY - 0.5
    const y0 = clampInt(Math.floor(sampleY), Math.ceil(cropHeight) - 1)
    const y1 = clampInt(y0 + 1, Math.ceil(cropHeight) - 1)
    const dy = Math.max(0, Math.min(1, sampleY - y0))

    for (let x = 0; x < width; x += 1) {
      const sampleX = (x + 0.5) * scaleX - 0.5
      const x0 = clampInt(Math.floor(sampleX), stride - 1)
      const x1 = clampInt(x0 + 1, stride - 1)
      const dx = Math.max(0, Math.min(1, sampleX - x0))

      const top = (logits[y0 * stride + x0] ?? 0) * (1 - dx) + (logits[y0 * stride + x1] ?? 0) * dx

      const bottom =
        (logits[y1 * stride + x0] ?? 0) * (1 - dx) + (logits[y1 * stride + x1] ?? 0) * dx

      const value = top * (1 - dy) + bottom * dy

      if (value > 0) {
        bytes[y * width + x] = 255
      }
    }
  }

  return bytes
}

/**
 * @param {import('../onnx/worker-core.mjs').WorkerCore} core
 * @param {DecodeRequest} message
 * @returns {Promise<import('../onnx/worker-core.mjs').WorkerReply>}
 */
async function runDecode(core, message) {
  const [encoder, decoder] = await core.init([message.encoderPath, message.decoderPath])

  if (!encoder || !decoder) {
    throw new Error('Segmentation sessions are missing')
  }

  const feed = promptFeed(message, decoder.session, message.maps)
  const outputs = await decoder.session.run(feed)
  const mask = bestMask(outputs)
  const bytes = thresholdMask({
    logits: new Float32Array(mask.data),
    cropWidth: mask.width,
    cropHeight: mask.height,
    width: message.width,
    height: message.height,
  })
  const png = await encodePng(bytes, message.width, message.height, 1)
  const data = new Uint8Array(png).buffer

  core.armIdle(message.idleMs)

  const epUsed = decoder.epUsed ?? encoder.epUsed

  return {
    result: {
      type: 'mask',
      id: message.id,
      score: mask.score,
      width: message.width,
      height: message.height,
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
  const type = /** @type {{ type?: string }} */ (message).type

  if (type === 'encode') {
    return runEncode(core, /** @type {EncodeRequest} */ (message))
  }

  if (type === 'decode') {
    return runDecode(core, /** @type {DecodeRequest} */ (message))
  }

  throw new Error(`Unknown segmentation request ${String(type)}`)
}
