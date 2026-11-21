import { parentPort } from 'node:worker_threads'

import * as ort from 'onnxruntime-node'

import { createSession, cpuOptions, modelInputSize, runWithFallback } from '../onnx/session.mjs'
import { inputTensorData } from './input-tensor.mjs'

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

/**
 * NCHW float32 input for the model.
 * u2net trains on ImageNet statistics, ISNet and RMBG on RGB centered at 0.5.
 */
function toTensor(input) {
  return new ort.Tensor('float32', inputTensorData(input), [1, 3, input.height, input.width])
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

const MIN_MASK_MAX = 0.01

/**
 * A real subject reaches well above one percent.
 * CoreML can return a flat mask without an error, so this triggers the cpu retry.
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
  const data = maskFromTensor(output)

  return { width, height, data: data.buffer, isUsable: maskIsUsable(data) }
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
      isUsable: (result) => {
        return result.isUsable
      },
      close: releaseSession,
    })

    return {
      type: 'result',
      id: message.id,
      width: value.width,
      height: value.height,
      data: value.data,
      epUsed,
    }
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
