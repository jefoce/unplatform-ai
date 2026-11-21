import { parentPort } from 'node:worker_threads'

import * as ort from 'onnxruntime-node'

import { createSession, cpuOptions, runWithFallback } from '../onnx/session.mjs'

const DEFAULT_IDLE_MS = 300_000
const MODEL_SIDE = 1024
const EMBEDDING_INPUTS = 3

let encoderSession = null
let decoderSession = null
let encoderPath = null
let decoderPath = null
let encoderEp = null
let idleTimer = null

/**
 * CoreML rejects the decoder's zero-element input_boxes tensor.
 * Both sessions stay on CPU, or DirectML on Windows.
 */
function sessionOptions() {
  if (process.platform === 'win32') {
    return { executionProviders: ['dml'] }
  }

  return cpuOptions()
}

function clearIdleTimer() {
  if (idleTimer !== null) {
    clearTimeout(idleTimer)
    idleTimer = null
  }
}

async function releaseSessions() {
  clearIdleTimer()

  const encoder = encoderSession
  const decoder = decoderSession

  encoderSession = null
  decoderSession = null
  encoderPath = null
  decoderPath = null
  encoderEp = null

  if (encoder !== null) {
    await encoder.release()
  }

  if (decoder !== null) {
    await decoder.release()
  }
}

function armIdleTimer(idleMs) {
  clearIdleTimer()
  idleTimer = setTimeout(() => {
    void releaseSessions()
  }, idleMs)

  if (typeof idleTimer.unref === 'function') {
    idleTimer.unref()
  }
}

async function ensureSessions(message, forceCpu) {
  if (
    encoderSession !== null &&
    decoderSession !== null &&
    encoderPath === message.encoderPath &&
    decoderPath === message.decoderPath &&
    !forceCpu
  ) {
    return { encoder: encoderSession, decoder: decoderSession, epUsed: encoderEp }
  }

  await releaseSessions()

  const options = forceCpu ? cpuOptions() : sessionOptions()
  const encoder = await createSession({
    ort,
    modelPath: message.encoderPath,
    options,
    tool: 'segment',
  })
  const decoder = await createSession({
    ort,
    modelPath: message.decoderPath,
    options,
    tool: 'segment',
  })

  encoderSession = encoder.session
  decoderSession = decoder.session
  encoderPath = message.encoderPath
  decoderPath = message.decoderPath
  encoderEp = encoder.epUsed

  return { encoder: encoderSession, decoder: decoderSession, epUsed: encoderEp }
}

function messageOf(error) {
  return error instanceof Error ? error.message : String(error)
}

function embeddingNames(session) {
  return session.outputNames
    .filter((name) => {
      return name.startsWith('image_embeddings')
    })
    .sort()
}

async function inferEncode(message, sessions) {
  const inputName = sessions.encoder.inputNames[0]

  if (inputName === undefined) {
    throw new Error('The segmentation encoder has no input')
  }

  const data = new Float32Array(message.data)
  const expected = MODEL_SIDE * MODEL_SIDE * 3

  if (data.length !== expected) {
    throw new Error(`The segmentation encoder needs ${expected} floats`)
  }

  const outputs = await sessions.encoder.run({
    [inputName]: new ort.Tensor('float32', data, [1, 3, MODEL_SIDE, MODEL_SIDE]),
  })
  const names = embeddingNames(sessions.encoder)

  if (names.length !== EMBEDDING_INPUTS) {
    throw new Error('The segmentation encoder did not return three embeddings')
  }

  return names.map((name) => {
    const tensor = outputs[name]

    if (tensor === undefined) {
      throw new Error(`The segmentation encoder did not return ${name}`)
    }

    const copy = Float32Array.from(tensor.data)

    return { dims: Array.from(tensor.dims), data: copy.buffer }
  })
}

async function runEncode(message) {
  const { value } = await runWithFallback({
    tool: 'segment',
    modelPath: message.encoderPath,
    open: (forceCpu) => {
      return ensureSessions(message, forceCpu)
    },
    run: (sessions) => {
      return inferEncode(message, sessions)
    },
    close: releaseSessions,
  })

  armIdleTimer(message.idleMs ?? DEFAULT_IDLE_MS)

  return { type: 'encoded', id: message.id, maps: value }
}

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

function bestMask(outputs) {
  const masks = outputs.pred_masks
  const scores = outputs.iou_scores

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
  let best = 0

  for (let index = 1; index < scores.data.length; index += 1) {
    if ((scores.data[index] ?? 0) > (scores.data[best] ?? 0)) {
      best = index
    }
  }

  const start = best * stride
  const slice = masks.data.subarray(start, start + stride)

  if (width <= 0 || height <= 0 || slice.length !== stride) {
    throw new Error('The segmentation decoder returned an empty mask')
  }

  return {
    score: Number(scores.data[best] ?? 0),
    dims: [1, 1, height, width],
    data: Float32Array.from(slice).buffer,
  }
}

async function runDecode(message) {
  const sessions = await ensureSessions(message)
  const feed = promptFeed(message, sessions.decoder, message.maps)
  const outputs = await sessions.decoder.run(feed)
  const mask = bestMask(outputs)

  armIdleTimer(message.idleMs ?? DEFAULT_IDLE_MS)

  return { type: 'mask', id: message.id, ...mask }
}

async function handle(message) {
  if (message.type === 'encode') {
    return runEncode(message)
  }

  if (message.type === 'decode') {
    return runDecode(message)
  }

  throw new Error(`Unknown segmentation request ${message.type}`)
}

parentPort.on('message', (message) => {
  handle(message)
    .then((result) => {
      const transfer =
        result.type === 'encoded'
          ? result.maps.map((map) => {
              return map.data
            })
          : [result.data]

      parentPort.postMessage(result, transfer)
    })
    .catch((error) => {
      parentPort.postMessage({
        type: 'error',
        id: message.id,
        message: messageOf(error),
      })
    })
})
