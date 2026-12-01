// @ts-check
/**
 * Restore worker. The layouts follow the upstream exports:
 * GFPGAN 1.4 takes a 512 RGB crop in -1..1, NAFNet a 0..1 RGB tile,
 * DDColor a 512 gray RGB frame and returns ab, YuNet returns cls/loc/kps
 * decoded the way opencv_zoo does.
 */

/**
 * @typedef {object} RestoreRequest
 * @property {number} [id]
 * @property {string} modelPath
 * @property {number} [idleMs]
 * @property {string} kind
 * @property {number} width
 * @property {number} height
 * @property {ArrayBuffer} data
 * @property {number} [size]
 * @property {number} [multipleOf]
 */

import * as ort from 'onnxruntime-node'

/**
 * @param {import('onnxruntime-node').Tensor} output
 * @returns {Float32Array}
 */
function floatData(output) {
  if (!(output.data instanceof Float32Array)) {
    throw new Error('Model returned no float tensor')
  }

  return output.data
}

/**
 * @param {import('onnxruntime-node').Tensor} output
 * @returns {{ width: number, height: number }}
 */
function spatialSize(output) {
  const dims = output.dims

  return { height: Number(dims[dims.length - 2]), width: Number(dims[dims.length - 1]) }
}

/**
 * @param {Uint8Array} pixels
 * @param {number} width
 * @param {number} height
 * @param {number} mean
 * @param {number} scale
 * @returns {Float32Array}
 */
function toChw(pixels, width, height, mean, scale) {
  const plane = width * height
  const out = new Float32Array(plane * 3)

  for (let index = 0; index < plane; index += 1) {
    for (let channel = 0; channel < 3; channel += 1) {
      out[channel * plane + index] = ((pixels[index * 3 + channel] ?? 0) / 255 - mean) * scale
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

/**
 * Min and max decide whether a model wrote -1..1 or 0..1.
 * @param {Float32Array} data
 * @returns {boolean}
 */
function isSigned(data) {
  let min = Infinity

  for (const value of data) {
    if (value < min) {
      min = value
    }
  }

  return min < -0.05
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
 * @param {import('../onnx/worker-core.mjs').WorkerCore} core
 * @param {RestoreRequest} request
 * @param {string} tool
 * @returns {Promise<import('../onnx/worker-core.mjs').WorkerReply>}
 */
async function runCrop(core, request, tool) {
  const size = request.size ?? 512
  const pixels = new Uint8Array(request.data)
  const signed = tool === 'gfpgan'
  const mean = signed ? 0.5 : 0
  const scale = signed ? 2 : 1

  const { value, epUsed } = await core.run({
    modelPath: request.modelPath,
    models: [request.modelPath],
    execute: async (sessions) => {
      const [model] = sessions
      const inputName = model?.session.inputNames[0]
      const outputName = model?.session.outputNames[0]

      if (!model || inputName === undefined || outputName === undefined) {
        throw new Error('Restore model has no input or output')
      }

      const tensor = new ort.Tensor('float32', toChw(pixels, size, size, mean, scale), [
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
    },
  })

  const result =
    /** @type {{ output: import('onnxruntime-node').Tensor, outputName: string[] }} */ (value)
  const output = result.output
  const data = floatData(output)
  const { width, height } = spatialSize(output)
  const channels = output.dims.length === 4 ? Number(output.dims[1]) : 3

  if (channels === 2) {
    const plane = width * height
    const out = new Uint8Array(plane * 2)

    for (let index = 0; index < plane; index += 1) {
      for (let channel = 0; channel < 2; channel += 1) {
        const raw = data[channel * plane + index] ?? 0
        const value = raw <= 1 && raw >= -1 ? (raw + 1) * 127.5 : raw

        out[index * 2 + channel] = Math.max(0, Math.min(255, Math.round(value)))
      }
    }

    const buffer = /** @type {ArrayBuffer} */ (out.buffer)

    return {
      result: {
        type: 'result',
        id: request.id,
        width,
        height,
        channels: 2,
        dtype: 'u8',
        data: buffer,
        epUsed,
      },
      transfer: [buffer],
    }
  }

  const bytes = chwToBytes(data, width, height, isSigned(data))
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

const DETECT_STRIDES = [8, 16, 32]
const DETECT_THRESHOLD = 0.6

/**
 * @param {Record<string, import('onnxruntime-node').Tensor>} outputs
 * @param {string[]} names
 * @param {string} prefix
 * @param {number} stride
 * @returns {import('onnxruntime-node').Tensor | null}
 */
function strideTensor(outputs, names, prefix, stride) {
  return pick(outputs, names, (name) => {
    return name.startsWith(prefix) && name.endsWith(String(stride))
  })
}

/**
 * YuNet decodes one stride of cls, obj, bbox and the 10 landmark values.
 * Box centers are cell offsets, sizes are exp() of the raw value, both in cells.
 * @param {{ cls: import('onnxruntime-node').Tensor, obj: import('onnxruntime-node').Tensor, bbox: import('onnxruntime-node').Tensor, kps: import('onnxruntime-node').Tensor }} tensors
 * @param {number} stride
 * @param {number} width
 * @param {number} height
 * @returns {number[][]}
 */
function decodeStride(tensors, stride, width, height) {
  const cls = floatData(tensors.cls)
  const obj = floatData(tensors.obj)
  const bbox = floatData(tensors.bbox)
  const kps = floatData(tensors.kps)
  const cols = Math.ceil(width / stride)
  const rows = Math.ceil(height / stride)
  const faces = []

  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const cell = row * cols + col
      const score = (cls[cell] ?? 0) * (obj[cell] ?? 0)

      if (score < DETECT_THRESHOLD) {
        continue
      }

      const base = cell * 4
      const centerX = (col + (bbox[base] ?? 0)) * stride
      const centerY = (row + (bbox[base + 1] ?? 0)) * stride
      const boxWidth = Math.exp(bbox[base + 2] ?? 0) * stride
      const boxHeight = Math.exp(bbox[base + 3] ?? 0) * stride
      const face = [
        centerX - boxWidth / 2,
        centerY - boxHeight / 2,
        centerX + boxWidth / 2,
        centerY + boxHeight / 2,
        score,
      ]

      for (let point = 0; point < 5; point += 1) {
        const x = kps[cell * 10 + point * 2] ?? 0
        const y = kps[cell * 10 + point * 2 + 1] ?? 0

        face.push((col + x) * stride, (row + y) * stride)
      }

      faces.push(face)
    }
  }

  return faces
}

/**
 * @param {number[][]} faces
 * @returns {number[][]}
 */
function nonMaximum(faces) {
  const sorted = [...faces].sort((a, b) => {
    return (b[4] ?? 0) - (a[4] ?? 0)
  })
  /** @type {number[][]} */
  const kept = []

  for (const face of sorted) {
    const overlaps = kept.some((other) => {
      return intersectionOverUnion(face, other) > 0.3
    })

    if (!overlaps) {
      kept.push(face)
    }
  }

  return kept
}

/**
 * @param {number[]} a
 * @param {number[]} b
 * @returns {number}
 */
function intersectionOverUnion(a, b) {
  const left = Math.max(a[0] ?? 0, b[0] ?? 0)
  const top = Math.max(a[1] ?? 0, b[1] ?? 0)
  const right = Math.min(a[2] ?? 0, b[2] ?? 0)
  const bottom = Math.min(a[3] ?? 0, b[3] ?? 0)
  const width = Math.max(0, right - left)
  const height = Math.max(0, bottom - top)
  const intersection = width * height
  const areaA = Math.max(0, (a[2] ?? 0) - (a[0] ?? 0)) * Math.max(0, (a[3] ?? 0) - (a[1] ?? 0))
  const areaB = Math.max(0, (b[2] ?? 0) - (b[0] ?? 0)) * Math.max(0, (b[3] ?? 0) - (b[1] ?? 0))
  const union = areaA + areaB - intersection

  return union > 0 ? intersection / union : 0
}

/**
 * @param {Record<string, import('onnxruntime-node').Tensor>} outputs
 * @param {string[]} names
 * @param {(name: string) => boolean} match
 * @returns {import('onnxruntime-node').Tensor | null}
 */
function pick(outputs, names, match) {
  for (const name of names) {
    if (match(name) && outputs[name]) {
      return outputs[name]
    }
  }

  return null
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
