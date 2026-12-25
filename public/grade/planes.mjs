// @ts-check

/**
 * One loop per function on purpose. WebKit leaves long functions with many loops
 * unoptimized, which made the glow step six times slower there.
 */

/**
 * A small copy of the picture and its scale to the full size.
 * @typedef {object} SmallSize
 * @property {number} width
 * @property {number} height
 * @property {number} factor
 */

/**
 * @param {number} width
 * @param {number} height
 * @param {number} shortSide Target short side of the small copy.
 * @returns {SmallSize}
 */
export function smallSize(width, height, shortSide) {
  const factor = Math.max(1, Math.round(Math.min(width, height) / shortSide))

  return { width: Math.ceil(width / factor), height: Math.ceil(height / factor), factor }
}

/**
 * @param {Float32Array} graded
 * @param {number} start
 * @param {number} end
 * @returns {number}
 */
function rowSum(graded, start, end) {
  let sum = 0

  for (let index = start; index < end; index += 3) {
    sum += graded[index] ?? 0
  }

  return sum
}

/**
 * @param {Float32Array} graded
 * @param {number} channel
 * @returns {Float32Array}
 */
function copyChannel(graded, channel) {
  const plane = new Float32Array(graded.length / 3)

  for (let index = 0, from = channel; index < plane.length; index += 1, from += 3) {
    plane[index] = graded[from] ?? 0
  }

  return plane
}

/**
 * Averages blocks of one channel into a small plane.
 * @param {Float32Array} graded
 * @param {number} channel
 * @param {{ width: number, height: number }} size
 * @param {SmallSize} small
 * @returns {Float32Array}
 */
export function shrinkChannel(graded, channel, size, small) {
  if (small.factor === 1) {
    return copyChannel(graded, channel)
  }

  const plane = new Float32Array(small.width * small.height)
  const { factor } = small

  for (let index = 0; index < plane.length; index += 1) {
    const left = (index % small.width) * factor
    const top = Math.floor(index / small.width) * factor
    const right = Math.min(size.width, left + factor)
    const bottom = Math.min(size.height, top + factor)
    let sum = 0

    for (let y = top; y < bottom; y += 1) {
      const row = y * size.width

      sum += rowSum(graded, (row + left) * 3 + channel, (row + right) * 3)
    }

    plane[index] = sum / ((bottom - top) * (right - left))
  }

  return plane
}

/**
 * Stretches one row of a small plane to the full width, bilinear in both directions.
 * @param {Float32Array} plane
 * @param {SmallSize} small
 * @param {number} y Row in the full picture.
 * @param {Float32Array} out
 * @returns {void}
 */
export function stretchRow(plane, small, y, out) {
  const { width, height, factor } = small

  if (factor === 1) {
    out.set(plane.subarray(y * width, (y + 1) * width))

    return
  }

  const down = Math.max(0, Math.min(height - 1, (y + 0.5) / factor - 0.5))
  const topRow = (down | 0) * width
  const bottomRow = Math.min(height - 1, (down | 0) + 1) * width
  const rowMix = down - (down | 0)

  for (let x = 0; x < out.length; x += 1) {
    const across = Math.max(0, Math.min(width - 1, (x + 0.5) / factor - 0.5))
    const left = across | 0
    const right = Math.min(width - 1, left + 1)
    const mix = across - left
    const top = (plane[topRow + left] ?? 0) * (1 - mix) + (plane[topRow + right] ?? 0) * mix
    const bottom =
      (plane[bottomRow + left] ?? 0) * (1 - mix) + (plane[bottomRow + right] ?? 0) * mix

    out[x] = top + (bottom - top) * rowMix
  }
}

/**
 * @param {Float32Array} from
 * @param {Float32Array} to
 * @param {number} width
 * @param {number} radius
 * @returns {void}
 */
function boxRows(from, to, width, radius) {
  const share = 1 / (2 * radius + 1)

  for (let row = 0; row < from.length; row += width) {
    let sum = 0

    for (let x = -radius; x <= radius; x += 1) {
      sum += from[row + Math.max(0, Math.min(width - 1, x))] ?? 0
    }

    for (let x = 0; x < width; x += 1) {
      to[row + x] = sum * share
      sum += from[row + Math.min(width - 1, x + radius + 1)] ?? 0
      sum -= from[row + Math.max(0, x - radius)] ?? 0
    }
  }
}

/**
 * Writes one blurred row, then moves the running column sums down by one.
 * @param {Float32Array} sums
 * @param {Float32Array} from
 * @param {Float32Array} to
 * @param {{ row: number, added: number, removed: number, share: number }} step Row starts.
 * @returns {void}
 */
function slideRow(sums, from, to, step) {
  const { row, added, removed, share } = step

  for (let x = 0; x < sums.length; x += 1) {
    const sum = sums[x] ?? 0

    to[row + x] = sum * share
    sums[x] = sum + (from[added + x] ?? 0) - (from[removed + x] ?? 0)
  }
}

/**
 * Column pass, done row by row so it stays in the processor cache.
 * @param {Float32Array} from
 * @param {Float32Array} to
 * @param {number} width
 * @param {number} radius
 * @returns {void}
 */
function boxColumns(from, to, width, radius) {
  const height = from.length / width
  const share = 1 / (2 * radius + 1)
  const sums = new Float32Array(width)

  for (let y = -radius; y <= radius; y += 1) {
    const row = Math.max(0, Math.min(height - 1, y)) * width

    for (let x = 0; x < width; x += 1) {
      sums[x] = (sums[x] ?? 0) + (from[row + x] ?? 0)
    }
  }

  for (let y = 0; y < height; y += 1) {
    slideRow(sums, from, to, {
      row: y * width,
      added: Math.min(height - 1, y + radius + 1) * width,
      removed: Math.max(0, y - radius) * width,
      share,
    })
  }
}

/**
 * Three box passes in place, close to a Gaussian with this sigma. Edges repeat.
 * @param {Float32Array} plane
 * @param {number} width
 * @param {number} sigma
 * @returns {void}
 */
export function blurPlane(plane, width, sigma) {
  const radius = Math.max(1, Math.round((Math.sqrt(4 * sigma * sigma + 1) - 1) / 2))
  const rows = new Float32Array(plane.length)

  for (let pass = 0; pass < 3; pass += 1) {
    boxRows(plane, rows, width, radius)
    boxColumns(rows, plane, width, radius)
  }
}
