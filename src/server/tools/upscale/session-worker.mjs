import { parentPort } from 'node:worker_threads'

import * as ort from 'onnxruntime-node'
import sharp from 'sharp'

import { createSession, cpuOptions, runWithFallback } from '../onnx/session.mjs'

const DEFAULT_IDLE_MS = 300_000
const MODEL_SCALE = 4

let active = null
let sessionPath = null
let idleTimer = null

function sessionOptions() {
  if (process.platform === 'win32') {
    return { executionProviders: ['dml'] }
  }

  return cpuOptions()
}

/**
 * Drops the session and its timer.
 * The worker process stays alive, so the next tile loads again.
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
    tool: 'upscale',
  })
  sessionPath = modelPath

  return active
}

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

function tensorShape(tensor) {
  const [batch, channels, height, width] = tensor.dims

  if (batch !== 1 || channels !== 3 || height === undefined || width === undefined) {
    throw new Error('Upscale model returned an unexpected tensor shape')
  }

  return { width, height }
}

function clampByte(value) {
  return Math.max(0, Math.min(255, Math.round(value * 255)))
}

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

async function resizeBuffer(input, width, height) {
  const resized = await sharp(Buffer.from(input.data), {
    raw: { width: input.width, height: input.height, channels: input.channels },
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

async function runTile(input, scale, modelPath, idleMs) {
  clearIdleTimer()

  try {
    const { value } = await runWithFallback({
      tool: 'upscale',
      modelPath,
      open: (forceCpu) => {
        return openSession(modelPath, forceCpu)
      },
      run: (modelState) => {
        return inferTile(input, modelState)
      },
      close: releaseSession,
    })

    if (scale === MODEL_SCALE) return value

    return resizeBuffer(value, input.width * scale, input.height * scale)
  } finally {
    armIdleTimer(idleMs)
  }
}

function post(message, transfer) {
  if (!parentPort) return

  parentPort.postMessage(message, transfer)
}

async function handle(message) {
  const input = {
    width: message.width,
    height: message.height,
    channels: message.channels,
    data: new Uint8ClampedArray(message.data),
  }
  const output = await runTile(input, message.scale, message.modelPath, message.idleMs)

  post(
    {
      type: 'result',
      id: message.id,
      width: output.width,
      height: output.height,
      channels: output.channels,
      data: output.data.buffer,
    },
    [output.data.buffer],
  )
}

parentPort?.on('message', (message) => {
  handle(message).catch((error) => {
    post({
      type: 'error',
      id: message?.id ?? null,
      message: error instanceof Error ? error.message : String(error),
    })
  })
})
