import { parentPort } from 'node:worker_threads'

import * as ort from 'onnxruntime-node'

import { createSession, cpuOptions, modelInputSize, runWithFallback } from '../onnx/session.mjs'

const DEFAULT_IDLE_MS = 300_000

let active = null
let sessionPath = null
let idleTimer = null

function sessionOptions() {
  if (process.platform === 'darwin') {
    return { executionProviders: ['coreml'] }
  }

  if (process.platform === 'win32') {
    return { executionProviders: ['dml'] }
  }

  return cpuOptions()
}

/**
 * Drops the session and its timer.
 * The worker process stays alive, so the next run loads again.
 */
async function releaseSession() {
  const current = active

  active = null
  sessionPath = null

  if (!current) return

  await current.session.release()
}

function clearIdleTimer() {
  if (!idleTimer) return

  clearTimeout(idleTimer)
  idleTimer = null
}

function armIdleTimer(idleMs) {
  clearIdleTimer()

  const delay = Number.isFinite(idleMs) && idleMs > 0 ? idleMs : DEFAULT_IDLE_MS

  idleTimer = setTimeout(() => {
    void releaseSession()
  }, delay)

  idleTimer.unref()
}

async function openSession(modelPath, forceCpu) {
  if (active && sessionPath === modelPath && (!forceCpu || active.epUsed === 'cpu')) {
    return active
  }

  await releaseSession()

  active = await createSession({
    ort,
    modelPath,
    options: forceCpu ? cpuOptions() : sessionOptions(),
    tool: 'matting',
  })
  sessionPath = modelPath

  return active
}

const IMAGENET_MEAN = [0.485, 0.456, 0.406]
const IMAGENET_STD = [0.229, 0.224, 0.225]

/**
 * NCHW float32 input.
 * u2net trains on ImageNet statistics, ISNet and RMBG on RGB centered at 0.5.
 */
function toTensor(input) {
  const plane = input.width * input.height
  const data = new Float32Array(plane * 3)
  const isImagenet = input.normalization === 'imagenet'

  for (let index = 0; index < plane; index += 1) {
    const base = index * input.channels

    for (let channel = 0; channel < 3; channel += 1) {
      const value = (input.data[base + channel] ?? 0) / 255
      const normalized = isImagenet
        ? (value - IMAGENET_MEAN[channel]) / IMAGENET_STD[channel]
        : value - 0.5

      data[plane * channel + index] = normalized
    }
  }

  return new ort.Tensor('float32', data, [1, 3, input.height, input.width])
}

function sigmoid(value) {
  return 1 / (1 + Math.exp(-value))
}

/**
 * Some exports end in a sigmoid, others in logits.
 * Values already inside 0..1 are clamped, the rest go through sigmoid.
 */
function maskFromTensor(tensor) {
  const source = tensor.data
  const data = new Float32Array(source.length)
  let min = Number.POSITIVE_INFINITY
  let max = Number.NEGATIVE_INFINITY

  for (const value of source) {
    if (value < min) min = value
    if (value > max) max = value
  }

  const isProbability = min >= 0 && max <= 1

  for (let index = 0; index < source.length; index += 1) {
    const value = source[index] ?? 0

    data[index] = isProbability ? Math.min(1, Math.max(0, value)) : sigmoid(value)
  }

  return data
}

function maskShape(tensor) {
  const dims = Array.from(tensor.dims)

  if (dims.length !== 4) {
    throw new Error(`The matting model returned ${dims.length} dimensions`)
  }

  const height = dims[2] ?? 0
  const width = dims[3] ?? 0

  if (!(width > 0 && height > 0) || width * height !== tensor.data.length) {
    throw new Error(`The matting model returned a ${width}x${height} mask`)
  }

  return { width, height }
}

async function inferMask(message, modelState) {
  const inputName = modelState.session.inputNames[0]

  if (!inputName) {
    throw new Error('The matting model has no input')
  }

  const outputs = await modelState.session.run({ [inputName]: toTensor(message) })
  const output = Object.values(outputs)[0]

  if (!(output instanceof ort.Tensor) || !(output.data instanceof Float32Array)) {
    throw new Error('The matting model returned no float mask')
  }

  const { width, height } = maskShape(output)

  return { width, height, data: maskFromTensor(output).buffer }
}

async function runMask(message) {
  clearIdleTimer()

  try {
    const { value, epUsed } = await runWithFallback({
      tool: 'matting',
      modelPath: message.modelPath,
      open: (forceCpu) => {
        return openSession(message.modelPath, forceCpu)
      },
      run: (modelState) => {
        return inferMask(message, modelState)
      },
      close: releaseSession,
    })

    return { type: 'result', id: message.id, ...value, epUsed }
  } finally {
    armIdleTimer(message.idleMs)
  }
}

async function describeModel(message) {
  clearIdleTimer()

  try {
    const modelState = await openSession(message.modelPath, false)
    const size = modelInputSize(modelState.session, message.fallbackSide)

    return {
      type: 'meta',
      id: message.id,
      width: size.width,
      height: size.height,
      epUsed: modelState.epUsed,
    }
  } finally {
    armIdleTimer(message.idleMs)
  }
}

function handle(message) {
  if (message.type === 'describe') {
    return describeModel(message)
  }

  if (message.type === 'mask') {
    return runMask(message)
  }

  throw new Error(`Unknown matting request ${message.type}`)
}

parentPort?.on('message', (message) => {
  handle(message)
    .then((result) => {
      if (result.type === 'meta') {
        parentPort?.postMessage(result)

        return
      }

      parentPort?.postMessage(result, [result.data])
    })
    .catch((error) => {
      parentPort?.postMessage({
        type: 'error',
        id: message.id,
        message: error instanceof Error ? error.message : String(error),
      })
    })
})
