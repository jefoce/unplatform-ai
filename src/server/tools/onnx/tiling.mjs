// @ts-check

/**
 * @typedef {object} TileRect
 * @property {number} x
 * @property {number} y
 * @property {number} width
 * @property {number} height
 */

/**
 * @typedef {object} TileSpan
 * @property {number} start
 * @property {number} length
 * @property {number} before
 * @property {number} after
 */

/**
 * @typedef {object} TilePlacement
 * @property {number} column
 * @property {number} row
 * @property {TileRect} source
 * @property {TileRect} dest
 */

/**
 * @typedef {object} TilePlan
 * @property {number} sourceWidth
 * @property {number} sourceHeight
 * @property {number} scale
 * @property {TileSpan[]} columns
 * @property {TileSpan[]} rows
 * @property {TilePlacement[]} tiles
 */

/**
 * @typedef {object} PixelBuffer
 * @property {number} width
 * @property {number} height
 * @property {3 | 4} channels
 * @property {Uint8ClampedArray} data
 */

/**
 * @typedef {object} WeightedTile
 * @property {PixelBuffer} buffer
 * @property {TileRect} dest
 * @property {Float32Array} weightsX
 * @property {Float32Array} weightsY
 */

/**
 * @param {{ length: number, tileSize: number, overlap: number }} params
 * @returns {TileSpan[]}
 */
function axisSpans(params) {
  const { length, tileSize, overlap } = params

  if (!Number.isInteger(length) || length < 1) {
    throw new RangeError(`Image side must be a positive integer, got ${String(length)}`)
  }

  const stride = Math.max(1, tileSize - overlap)
  /** @type {TileSpan[]} */
  const spans = []
  /** @type {TileSpan | null} */
  let previous = null

  for (let start = 0; ; start += stride) {
    /** @type {TileSpan} */
    const span = {
      start,
      length: Math.min(tileSize, length - start),
      before: 0,
      after: 0,
    }

    if (previous !== null) {
      const shared = Math.max(0, previous.start + previous.length - start)

      previous.after = shared
      span.before = shared
    }

    spans.push(span)
    previous = span

    if (start + tileSize >= length) {
      break
    }
  }

  return spans
}

/**
 * @param {{ width: number, height: number, scale: number, tileSize: number, overlap: number }} params
 * @returns {TilePlan}
 */
export function planTiles(params) {
  const { width, height, scale, tileSize, overlap } = params
  const columns = axisSpans({ length: width, tileSize, overlap })
  const rows = axisSpans({ length: height, tileSize, overlap })
  /** @type {TilePlacement[]} */
  const tiles = []

  for (const [row, spanY] of rows.entries()) {
    for (const [column, spanX] of columns.entries()) {
      tiles.push({
        column,
        row,
        source: {
          x: spanX.start,
          y: spanY.start,
          width: spanX.length,
          height: spanY.length,
        },
        dest: {
          x: spanX.start * scale,
          y: spanY.start * scale,
          width: spanX.length * scale,
          height: spanY.length * scale,
        },
      })
    }
  }

  return { sourceWidth: width, sourceHeight: height, scale, columns, rows, tiles }
}

/**
 * @param {TileSpan} span
 * @param {number} scale
 * @returns {Float32Array}
 */
export function axisWeights(span, scale) {
  const length = span.length * scale
  const left = span.before * scale
  const right = span.after * scale
  const weights = new Float32Array(length)

  for (let index = 0; index < length; index += 1) {
    let weight = 1

    if (left > 0 && index < left) {
      weight = index / left
    }

    if (right > 0) {
      const fade = (length - index) / right

      if (fade < weight) {
        weight = fade
      }
    }

    weights[index] = weight
  }

  return weights
}

/**
 * @param {PixelBuffer} source
 * @param {TileRect} rect
 * @returns {PixelBuffer}
 */
export function cropBuffer(source, rect) {
  const { channels } = source
  const data = new Uint8ClampedArray(rect.width * rect.height * channels)
  const rowBytes = rect.width * channels

  for (let y = 0; y < rect.height; y += 1) {
    const from = ((rect.y + y) * source.width + rect.x) * channels

    data.set(source.data.subarray(from, from + rowBytes), y * rowBytes)
  }

  return { width: rect.width, height: rect.height, channels, data }
}
/**
 * @param {{ tile: WeightedTile, width: number, height: number }} params
 * @returns {void}
 */
function assertTileInside(params) {
  const { tile, width, height } = params
  const { dest, buffer } = tile

  if (
    dest.x < 0 ||
    dest.y < 0 ||
    dest.x + dest.width > width ||
    dest.y + dest.height > height ||
    buffer.width !== dest.width ||
    buffer.height !== dest.height
  ) {
    throw new RangeError('Tile falls outside the output image')
  }
}

/**
 * Full-output accumulators for a weighted tile blend. Add each tile as it
 * finishes so the upscale does not keep every tile buffer alive at once.
 * @param {{ width: number, height: number, channels: 3 | 4 }} params
 */
export function createBlendAccumulator(params) {
  const { width, height, channels } = params
  const sums = new Float32Array(width * height * channels)
  const totals = new Float32Array(width * height)

  /**
   * @param {WeightedTile} tile
   * @returns {void}
   */
  function add(tile) {
    const { dest, buffer, weightsX, weightsY } = tile

    assertTileInside({ tile, width, height })

    for (let y = 0; y < dest.height; y += 1) {
      const weightY = weightsY[y] ?? 0

      for (let x = 0; x < dest.width; x += 1) {
        const weight = (weightsX[x] ?? 0) * weightY
        const target = (dest.y + y) * width + dest.x + x
        const source = (y * buffer.width + x) * channels

        totals[target] = (totals[target] ?? 0) + weight

        for (let channel = 0; channel < channels; channel += 1) {
          const index = target * channels + channel

          sums[index] = (sums[index] ?? 0) + (buffer.data[source + channel] ?? 0) * weight
        }
      }
    }
  }

  /**
   * @returns {PixelBuffer}
   */
  function finish() {
    const data = new Uint8ClampedArray(width * height * channels)

    for (const [pixel, total_] of totals.entries()) {
      const total = total_ ?? 0

      if (total <= 0) {
        continue
      }

      for (let channel = 0; channel < channels; channel += 1) {
        const index = pixel * channels + channel

        data[index] = Math.round((sums[index] ?? 0) / total)
      }
    }

    return { width, height, channels, data }
  }

  return { add, finish }
}

/**
 * @param {{ width: number, height: number, channels: 3 | 4, tiles: WeightedTile[] }} params
 * @returns {PixelBuffer}
 */
export function blendTiles(params) {
  const { width, height, channels, tiles } = params
  const accumulator = createBlendAccumulator({ width, height, channels })

  for (const tile of tiles) {
    accumulator.add(tile)
  }

  return accumulator.finish()
}
