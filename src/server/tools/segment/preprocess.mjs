// @ts-check
import * as ort from 'onnxruntime-node'

const MODEL_SIDE = 1024
const EMBEDDING_INPUTS = 3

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
 * @property {ArrayBuffer} data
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
 * @property {number} [idleMs]
 */

/**
 * CoreML rejects the decoder's zero-element input_boxes tensor.
 * Both sessions stay on CPU, or DirectML on Windows.
 * @returns {string[]}
 */
export function executionProviders() {
  if (process.platform === 'win32') {
    return ['dml']
  }

  return []
}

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
 * @returns {Promise<EmbeddedMap[]>}
 */
async function inferEncode(message, modelState) {
  const inputName = modelState.session.inputNames[0]

  if (inputName === undefined) {
    throw new Error('The segmentation encoder has no input')
  }

  const data = new Float32Array(message.data)
  const expected = MODEL_SIDE * MODEL_SIDE * 3

  if (data.length !== expected) {
    throw new Error(`The segmentation encoder needs ${expected} floats`)
  }

  const outputs = await modelState.session.run({
    [inputName]: new ort.Tensor('float32', data, [1, 3, MODEL_SIDE, MODEL_SIDE]),
  })
  const names = embeddingNames(modelState.session)

  if (names.length !== EMBEDDING_INPUTS) {
    throw new Error('The segmentation encoder did not return three embeddings')
  }

  return names.map((name) => {
    const tensor = outputs[name]

    if (tensor === undefined) {
      throw new Error(`The segmentation encoder did not return ${name}`)
    }

    const copy = Float32Array.from(/** @type {Float32Array} */ (tensor.data))

    return { dims: Array.from(tensor.dims), data: copy.buffer }
  })
}

/**
 * @param {import('../onnx/worker-core.mjs').WorkerCore} core
 * @param {EncodeRequest} message
 * @returns {Promise<import('../onnx/worker-core.mjs').WorkerReply>}
 */
async function runEncode(core, message) {
  const { value } = await core.run({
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
  const maps = /** @type {EmbeddedMap[]} */ (value)

  core.armIdle(message.idleMs)

  return {
    result: { type: 'encoded', id: message.id, maps },
    transfer: maps.map((map) => {
      return map.data
    }),
  }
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

  if (box.length !== 0 && box.length !== 4) {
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
    input_boxes: new ort.Tensor('float32', box, box.length === 0 ? [1, 0, 4] : [1, 1, 4]),
  }

  const names = decoder.inputNames
    .filter((name) => {
      return name.startsWith('image_embeddings')
    })
    .sort()

  if (names.length !== EMBEDDING_INPUTS || embeddings.length !== EMBEDDING_INPUTS) {
    throw new Error('The segmentation decoder needs three embeddings')
  }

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
 * @param {import('onnxruntime-node').InferenceSession.ReturnType} outputs
 * @returns {{ score: number, dims: number[], data: ArrayBuffer }}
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
  let best = 0

  for (let index = 1; index < scoreData.length; index += 1) {
    if ((scoreData[index] ?? 0) > (scoreData[best] ?? 0)) {
      best = index
    }
  }

  const start = best * stride
  const slice = maskData.subarray(start, start + stride)

  if (width <= 0 || height <= 0 || slice.length !== stride) {
    throw new Error('The segmentation decoder returned an empty mask')
  }

  return {
    score: Number(scoreData[best] ?? 0),
    dims: [1, 1, height, width],
    data: Float32Array.from(slice).buffer,
  }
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

  core.armIdle(message.idleMs)

  return {
    result: { type: 'mask', id: message.id, ...mask },
    transfer: [mask.data],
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
