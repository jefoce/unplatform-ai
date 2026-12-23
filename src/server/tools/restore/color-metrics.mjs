// @ts-check

import { isEmpty } from 'lodash-es'

/**
 * @typedef {object} LabImage
 * @property {number} width
 * @property {number} height
 * @property {Uint8ClampedArray} data
 */

/**
 * @param {ArrayLike<number>} data
 * @param {number} width
 * @param {number} height
 * @returns {{ row: number, column: number }}
 */
function planeChanges(data, width, height) {
  let row = 0
  let column = 0

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const value = data[y * width + x] ?? 0

      if (x > 0) {
        column += Math.abs(value - (data[y * width + x - 1] ?? 0))
      }

      if (y > 0) {
        row += Math.abs(value - (data[(y - 1) * width + x] ?? 0))
      }
    }
  }

  return { row, column }
}

/**
 * Row-to-row over column-to-column change of one plane. A horizontal
 * stripe artifact raises the row change while the columns stay put.
 * @param {ArrayLike<number>} data
 * @param {number} width
 * @param {number} height
 * @returns {number}
 */
export function stripeRatio(data, width, height) {
  if (width < 2 || height < 2) {
    return 1
  }

  const { row, column } = planeChanges(data, width, height)

  if (column === 0) {
    return row === 0 ? 1 : Infinity
  }

  return row / column
}

const HALO_EDGE_THRESHOLD = 20
const HALO_NEAR_RADIUS = 3
const HALO_FAR_MIN = 6
const HALO_FAR_MAX = 10

/**
 * @param {ArrayLike<number>} l
 * @param {number} width
 * @param {number} height
 * @param {number} x
 * @param {number} y
 * @returns {boolean}
 */
function isEdgePixel(l, width, height, x, y) {
  const left = l[y * width + Math.max(0, x - 1)] ?? 0
  const right = l[y * width + Math.min(width - 1, x + 1)] ?? 0
  const up = l[Math.max(0, y - 1) * width + x] ?? 0
  const down = l[Math.min(height - 1, y + 1) * width + x] ?? 0

  return Math.abs(right - left) >= HALO_EDGE_THRESHOLD || Math.abs(down - up) >= HALO_EDGE_THRESHOLD
}

/**
 * @param {ArrayLike<number>} l
 * @param {number} width
 * @param {number} height
 * @param {Int16Array} distance
 * @param {Int32Array} queue
 * @returns {number}
 */
function markEdges(l, width, height, distance, queue) {
  let tail = 0

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = y * width + x

      if (isEdgePixel(l, width, height, x, y)) {
        distance[index] = 0
        queue[tail] = index
        tail += 1
      }
    }
  }

  return tail
}

/**
 * @param {number} index
 * @param {number} width
 * @param {number} height
 * @returns {number[]}
 */
function neighbourIndices(index, width, height) {
  const x = index % width
  const y = (index - x) / width

  return [
    x > 0 ? index - 1 : -1,
    x < width - 1 ? index + 1 : -1,
    y > 0 ? index - width : -1,
    y < height - 1 ? index + width : -1,
  ]
}

/**
 * @param {{ width: number, height: number, distance: Int16Array, queue: Int32Array, tail: number }} params
 * @returns {void}
 */
function spreadEdges(params) {
  const { width, height, distance, queue, tail: startTail } = params
  let head = 0
  let tail = startTail

  while (head < tail) {
    const index = queue[head] ?? 0
    const depth = distance[index] ?? 0

    head += 1

    if (depth >= HALO_FAR_MAX) {
      continue
    }

    for (const neighbour of neighbourIndices(index, width, height)) {
      if (neighbour >= 0 && (distance[neighbour] ?? -1) < 0) {
        distance[neighbour] = depth + 1
        queue[tail] = neighbour
        tail += 1
      }
    }
  }
}

/**
 * Manhattan distance to the nearest strong L edge, capped at the far band.
 * -1 means no edge within the cap.
 * @param {ArrayLike<number>} l
 * @param {number} width
 * @param {number} height
 * @returns {Int16Array}
 */
function edgeDistances(l, width, height) {
  const count = width * height
  const distance = new Int16Array(count).fill(-1)
  const queue = new Int32Array(count)
  const tail = markEdges(l, width, height, distance, queue)

  spreadEdges({ width, height, distance, queue, tail })

  return distance
}

/**
 * @param {Uint8ClampedArray} data
 * @param {number} index
 * @returns {number}
 */
function chromaOf(data, index) {
  const a = (data[index * 3 + 1] ?? 128) - 128
  const b = (data[index * 3 + 2] ?? 128) - 128

  return Math.hypot(a, b)
}

/**
 * @param {LabImage} image
 * @returns {Float32Array}
 */
function chromaMagnitudes(image) {
  const count = image.width * image.height
  const out = new Float32Array(count)

  for (let index = 0; index < count; index += 1) {
    out[index] = chromaOf(image.data, index)
  }

  return out
}

/**
 * Percentile of the chroma magnitude in Lab units. Fraction is 0 to 1.
 * @param {LabImage} image
 * @param {number} fraction
 * @returns {number}
 */
export function chromaPercentile(image, fraction) {
  const sorted = Float32Array.from(chromaMagnitudes(image))

  if (isEmpty(sorted)) {
    return 0
  }

  sorted.sort()

  const rank = Math.min(sorted.length - 1, Math.max(0, Math.round(fraction * (sorted.length - 1))))

  return sorted[rank] ?? 0
}

/**
 * @param {LabImage} image
 * @param {Int16Array} distance
 * @returns {{ nearSum: number, nearCount: number, farSum: number, farCount: number }}
 */
function haloBands(image, distance) {
  const { width, height, data } = image
  const count = width * height
  let nearSum = 0
  let nearCount = 0
  let farSum = 0
  let farCount = 0

  for (let index = 0; index < count; index += 1) {
    const chroma = chromaOf(data, index)
    const depth = distance[index] ?? -1

    if (depth >= 0 && depth <= HALO_NEAR_RADIUS) {
      nearSum += chroma
      nearCount += 1
    } else if (depth >= HALO_FAR_MIN && depth <= HALO_FAR_MAX) {
      farSum += chroma
      farCount += 1
    }
  }

  return { nearSum, nearCount, farSum, farCount }
}

/**
 * Mean chroma in a 3 px band around strong L edges over the chroma 6 to
 * 10 px away. A clean edge sits near 1, bleeding pushes it away from 1.
 * @param {LabImage} image
 * @returns {number}
 */
export function haloRatio(image) {
  const { width, height, data } = image
  const count = width * height
  const l = new Float32Array(count)

  for (let index = 0; index < count; index += 1) {
    l[index] = data[index * 3] ?? 0
  }

  const distance = edgeDistances(l, width, height)
  const { nearSum, nearCount, farSum, farCount } = haloBands(image, distance)

  if (nearCount === 0 || farCount === 0) {
    return 1
  }

  const far = farSum / farCount

  if (far === 0) {
    return nearSum === 0 ? 1 : Infinity
  }

  return nearSum / nearCount / far
}
