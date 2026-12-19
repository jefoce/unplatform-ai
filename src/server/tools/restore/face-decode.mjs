// @ts-check

/**
 * @param {import('onnxruntime-node').Tensor} output
 * @returns {Float32Array}
 */
export function floatData(output) {
  if (!(output.data instanceof Float32Array)) {
    throw new Error('Model returned no float tensor')
  }

  return output.data
}

export const DETECT_STRIDES = [8, 16, 32]
const DETECT_THRESHOLD = 0.6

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
 * @param {Record<string, import('onnxruntime-node').Tensor>} outputs
 * @param {string[]} names
 * @param {string} prefix
 * @param {number} stride
 * @returns {import('onnxruntime-node').Tensor | null}
 */
export function strideTensor(outputs, names, prefix, stride) {
  return pick(outputs, names, (name) => {
    return name.startsWith(prefix) && name.endsWith(String(stride))
  })
}

/**
 * @param {Float32Array} bbox
 * @param {number} cell
 * @param {number} col
 * @param {number} row
 * @param {number} stride
 * @returns {{ centerX: number, centerY: number, boxWidth: number, boxHeight: number }}
 */
function cellBox(bbox, cell, col, row, stride) {
  const base = cell * 4
  const centerX = (col + (bbox[base] ?? 0)) * stride
  const centerY = (row + (bbox[base + 1] ?? 0)) * stride
  const boxWidth = Math.exp(bbox[base + 2] ?? 0) * stride
  const boxHeight = Math.exp(bbox[base + 3] ?? 0) * stride

  return { centerX, centerY, boxWidth, boxHeight }
}

/**
 * @param {Float32Array} kps
 * @param {number} cell
 * @param {number} col
 * @param {number} row
 * @param {number} stride
 * @returns {number[]}
 */
function landmarkPoints(kps, cell, col, row, stride) {
  const points = []

  for (let point = 0; point < 5; point += 1) {
    const x = kps[cell * 10 + point * 2] ?? 0
    const y = kps[cell * 10 + point * 2 + 1] ?? 0

    points.push((col + x) * stride, (row + y) * stride)
  }

  return points
}

/**
 * @param {{ cls: Float32Array, obj: Float32Array, bbox: Float32Array, kps: Float32Array }} data
 * @param {number} cell
 * @param {number} col
 * @param {number} row
 * @param {number} stride
 * @returns {number[] | null}
 */
function decodeCell(data, cell, col, row, stride) {
  const { cls, obj, bbox, kps } = data
  const score = (cls[cell] ?? 0) * (obj[cell] ?? 0)

  if (score < DETECT_THRESHOLD) {
    return null
  }

  const { centerX, centerY, boxWidth, boxHeight } = cellBox(bbox, cell, col, row, stride)
  const face = [
    centerX - boxWidth / 2,
    centerY - boxHeight / 2,
    centerX + boxWidth / 2,
    centerY + boxHeight / 2,
    score,
  ]

  face.push(...landmarkPoints(kps, cell, col, row, stride))

  return face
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
export function decodeStride(tensors, stride, width, height) {
  const cls = floatData(tensors.cls)
  const obj = floatData(tensors.obj)
  const bbox = floatData(tensors.bbox)
  const kps = floatData(tensors.kps)
  const cols = Math.ceil(width / stride)
  const rows = Math.ceil(height / stride)
  const data = { cls, obj, bbox, kps }
  const faces = []

  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const face = decodeCell(data, row * cols + col, col, row, stride)

      if (face) {
        faces.push(face)
      }
    }
  }

  return faces
}

/**
 * @param {number[]} face
 * @returns {{ left: number, top: number, right: number, bottom: number }}
 */
function faceRect(face) {
  return {
    left: face[0] ?? 0,
    top: face[1] ?? 0,
    right: face[2] ?? 0,
    bottom: face[3] ?? 0,
  }
}

/**
 * @param {{ left: number, top: number, right: number, bottom: number }} rect
 * @returns {number}
 */
function rectArea(rect) {
  return Math.max(0, rect.right - rect.left) * Math.max(0, rect.bottom - rect.top)
}

/**
 * @param {number[]} a
 * @param {number[]} b
 * @returns {number}
 */
function intersectionOverUnion(a, b) {
  const rectA = faceRect(a)
  const rectB = faceRect(b)
  const left = Math.max(rectA.left, rectB.left)
  const top = Math.max(rectA.top, rectB.top)
  const right = Math.min(rectA.right, rectB.right)
  const bottom = Math.min(rectA.bottom, rectB.bottom)
  const width = Math.max(0, right - left)
  const height = Math.max(0, bottom - top)
  const intersection = width * height
  const union = rectArea(rectA) + rectArea(rectB) - intersection

  return union > 0 ? intersection / union : 0
}

/**
 * @param {number[][]} faces
 * @returns {number[][]}
 */
export function nonMaximum(faces) {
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
