import { parentPort } from 'node:worker_threads'

import * as ort from 'onnxruntime-node'

const DEFAULT_IDLE_MS = 300_000

let session = null
let sessionPath = null
let idleTimer = null

function sessionOptions() {
  if (process.platform === 'darwin') {
    return { executionProviders: ['coreml'] }
  }

  if (process.platform === 'win32') {
    return { executionProviders: ['dml'] }
  }

  return { executionProviders: ['cpu'], enableCpuMemArena: false, enableMemPattern: false }
}

/**
 * Drops the session and its timer.
 * The worker process stays alive, so the next run loads again.
 */
async function releaseSession() {
  const current = session

  session = null
  sessionPath = null

  if (!current) return

  await current.release()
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

async function openSession(modelPath) {
  if (session && sessionPath === modelPath) return session

  await releaseSession()

  session = await ort.InferenceSession.create(modelPath, sessionOptions())
  sessionPath = modelPath

  return session
}

/**
 * RMBG-1.4 expects RGB scaled by 255, mean 0.5 and unit deviation.
 */
function toTensor(input) {
  const plane = input.width * input.height
  const data = new Float32Array(plane * 3)

  for (let index = 0; index < plane; index += 1) {
    const base = index * input.channels

    data[index] = (input.data[base] ?? 0) / 255 - 0.5
    data[plane + index] = (input.data[base + 1] ?? 0) / 255 - 0.5
    data[plane * 2 + index] = (input.data[base + 2] ?? 0) / 255 - 0.5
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

async function runMask(message) {
  clearIdleTimer()

  try {
    const active = await openSession(message.modelPath)
    const inputName = active.inputNames[0]

    if (!inputName) {
      throw new Error('The matting model has no input')
    }

    const outputs = await active.run({ [inputName]: toTensor(message) })
    const output = Object.values(outputs)[0]

    if (!(output instanceof ort.Tensor) || !(output.data instanceof Float32Array)) {
      throw new Error('The matting model returned no float mask')
    }

    const { width, height } = maskShape(output)
    const data = maskFromTensor(output).buffer

    return { id: message.id, width, height, data }
  } finally {
    armIdleTimer(message.idleMs)
  }
}

parentPort?.on('message', (message) => {
  if (message.type !== 'mask') return

  runMask(message)
    .then((result) => {
      parentPort?.postMessage({ type: 'result', ...result }, [result.data])
    })
    .catch((error) => {
      parentPort?.postMessage({
        type: 'error',
        id: message.id,
        message: error instanceof Error ? error.message : String(error),
      })
    })
})
