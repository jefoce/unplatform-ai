// @ts-check
import * as ort from 'onnxruntime-node'

/**
 * @typedef {object} RifeRequest
 * @property {number} [id]
 * @property {string} modelPath
 * @property {number} [idleMs]
 * @property {number} width
 * @property {number} height
 * @property {ArrayBuffer} data
 * @property {ArrayBuffer} data2
 * @property {number} timestep
 * @property {number} [multipleOf]
 */

/**
 * @param {number} value
 * @param {number} multiple
 * @returns {number}
 */
function padTo(value, multiple) {
  return Math.ceil(value / multiple) * multiple
}

/**
 * @param {Uint8Array} rgb
 * @param {number} width
 * @param {number} height
 * @param {number} padWidth
 * @param {number} padHeight
 * @returns {Float32Array}
 */
function toChw(rgb, width, height, padWidth, padHeight) {
  const out = new Float32Array(3 * padWidth * padHeight)

  for (let y = 0; y < padHeight; y += 1) {
    const sourceY = Math.min(y, height - 1)

    for (let x = 0; x < padWidth; x += 1) {
      const sourceX = Math.min(x, width - 1)
      const source = (sourceY * width + sourceX) * 3
      const target = y * padWidth + x

      out[target] = (rgb[source] ?? 0) / 255
      out[padWidth * padHeight + target] = (rgb[source + 1] ?? 0) / 255
      out[2 * padWidth * padHeight + target] = (rgb[source + 2] ?? 0) / 255
    }
  }

  return out
}

/**
 * @param {readonly string[]} names
 * @returns {{ time: string, first: string, second: string, scale: string | null }}
 */
function tensorNames(names) {
  const time = [...names].reverse().find((name) => {
    return /timestep|time|^t$/i.test(name)
  })
  const scale = names.find((name) => {
    return /scale/i.test(name)
  })
  const frames = names.filter((name) => {
    return name !== time && name !== scale
  })

  return {
    time: time ?? 'timestep',
    first: frames[0] ?? '',
    second: frames[1] ?? '',
    scale: scale ?? null,
  }
}

/**
 * @param {import('onnxruntime-node').InferenceSession} session
 * @param {RifeRequest} request
 * @param {number} padWidth
 * @param {number} padHeight
 * @returns {Record<string, import('onnxruntime-node').Tensor>}
 */
function singleInput(session, request, padWidth, padHeight) {
  const { width, height, timestep } = request
  const name = session.inputNames[0] ?? ''
  const plane = padWidth * padHeight
  const data = new Float32Array(plane * 7)

  data.set(toChw(new Uint8Array(request.data), width, height, padWidth, padHeight), 0)
  data.set(toChw(new Uint8Array(request.data2), width, height, padWidth, padHeight), plane * 3)
  data.fill(timestep, plane * 6)

  return { [name]: new ort.Tensor('float32', data, [1, 7, padHeight, padWidth]) }
}

/**
 * @param {import('onnxruntime-node').InferenceSession} session
 * @param {RifeRequest} request
 * @param {number} padWidth
 * @param {number} padHeight
 * @returns {Promise<import('onnxruntime-node').Tensor>}
 */
async function runModel(session, request, padWidth, padHeight) {
  if (session.inputNames.length === 1) {
    const single = singleInput(session, request, padWidth, padHeight)
    const singleOutputs = await session.run(single)
    const singleName = session.outputNames[0] ?? Object.keys(singleOutputs)[0] ?? ''
    const singleOutput = singleOutputs[singleName]

    if (!singleOutput) {
      throw new Error('The RIFE model returned no output')
    }

    return singleOutput
  }

  const { width, height, timestep } = request
  const names = tensorNames(session.inputNames)
  const inputs = {
    [names.first]: new ort.Tensor(
      'float32',
      toChw(new Uint8Array(request.data), width, height, padWidth, padHeight),
      [1, 3, padHeight, padWidth],
    ),
    [names.second]: new ort.Tensor(
      'float32',
      toChw(new Uint8Array(request.data2), width, height, padWidth, padHeight),
      [1, 3, padHeight, padWidth],
    ),
    [names.time]: new ort.Tensor('float32', new Float32Array([timestep]), [1]),
  }

  if (names.scale !== null) {
    inputs[names.scale] = new ort.Tensor('float32', new Float32Array([1]), [1])
  }

  const outputs = await session.run(inputs)
  const outputName = session.outputNames[0] ?? Object.keys(outputs)[0] ?? ''
  const output = outputs[outputName]

  if (!output) {
    throw new Error('The RIFE model returned no output')
  }

  return output
}

/**
 * @param {import('onnxruntime-node').Tensor} output
 * @param {RifeRequest} request
 * @param {number} padWidth
 * @returns {ArrayBuffer}
 */
function toFrame(output, request, padWidth) {
  const { width, height } = request
  const flat = output.data instanceof Float32Array ? output.data : new Float32Array(0)
  const data = new Uint8Array(width * height * 3)
  const padHeight = Math.ceil(height / (request.multipleOf ?? 32)) * (request.multipleOf ?? 32)

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      for (let channel = 0; channel < 3; channel += 1) {
        const source = channel * padWidth * padHeight + y * padWidth + x
        const value = Math.round((flat[source] ?? 0) * 255)

        data[(y * width + x) * 3 + channel] = Math.max(0, Math.min(255, value))
      }
    }
  }

  return /** @type {ArrayBuffer} */ (data.buffer)
}

/**
 * @param {import('../onnx/worker-core.mjs').WorkerCore} core
 * @param {RifeRequest} request
 */
async function inferRife(core, request) {
  const { modelPath, width, height } = request
  const multiple = request.multipleOf ?? 32
  const padWidth = padTo(width, multiple)
  const padHeight = padTo(height, multiple)

  const { value, epUsed } = await core.run({
    modelPath,
    models: [modelPath],
    execute: async (sessions) => {
      const [model] = sessions

      if (!model) {
        throw new Error('The RIFE session did not open')
      }

      return runModel(model.session, request, padWidth, padHeight)
    },
  })

  const tensor = /** @type {import('onnxruntime-node').Tensor} */ (value)
  const buffer = toFrame(tensor, request, padWidth)

  return {
    result: {
      type: 'result',
      id: request.id,
      epUsed,
      width,
      height,
      channels: 3,
      dtype: 'u8',
      data: buffer,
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
  const request = /** @type {RifeRequest} */ (message)

  try {
    return await inferRife(core, request)
  } finally {
    core.armIdle(request.idleMs)
  }
}
