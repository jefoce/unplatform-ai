// @ts-check

/**
 * Bilinear resize of one float plane, mapping pixel centers the same way
 * for both planes so neither borrows the other plane's dimensions.
 * @param {Float32Array} src
 * @param {number} width
 * @param {number} height
 * @param {number} outWidth
 * @param {number} outHeight
 * @returns {Float32Array}
 */
export function resizePlane(src, width, height, outWidth, outHeight) {
  const out = new Float32Array(outWidth * outHeight)
  const scaleX = width / outWidth
  const scaleY = height / outHeight

  for (let y = 0; y < outHeight; y += 1) {
    const sourceY = Math.min(Math.max((y + 0.5) * scaleY - 0.5, 0), height - 1)
    const y0 = Math.floor(sourceY)
    const y1 = Math.min(y0 + 1, height - 1)
    const fy = sourceY - y0

    for (let x = 0; x < outWidth; x += 1) {
      const sourceX = Math.min(Math.max((x + 0.5) * scaleX - 0.5, 0), width - 1)
      const x0 = Math.floor(sourceX)
      const x1 = Math.min(x0 + 1, width - 1)
      const fx = sourceX - x0
      const top = (src[y0 * width + x0] ?? 0) * (1 - fx) + (src[y0 * width + x1] ?? 0) * fx
      const bottom = (src[y1 * width + x0] ?? 0) * (1 - fx) + (src[y1 * width + x1] ?? 0) * fx

      out[y * outWidth + x] = top * (1 - fy) + bottom * fy
    }
  }

  return out
}

/**
 * @param {Float32Array} data
 * @param {number} index
 * @returns {number}
 */
function valueAt(data, index) {
  return data[index] ?? 0
}

/**
 * Fills the 3x3 window centered on one channel sample.
 * @param {Float32Array} data
 * @param {number} width
 * @param {number} height
 * @param {number} x
 * @param {number} y
 * @param {number} channel
 * @param {Float32Array} window
 * @returns {number}
 */
function fillMedianWindow(data, width, height, x, y, channel, window) {
  let count = 0

  for (let dy = -1; dy <= 1; dy += 1) {
    const qy = Math.min(Math.max(y + dy, 0), height - 1)

    for (let dx = -1; dx <= 1; dx += 1) {
      const qx = Math.min(Math.max(x + dx, 0), width - 1)

      window[count] = data[(qy * width + qx) * 2 + channel] ?? 0
      count += 1
    }
  }

  return count
}

/**
 * @param {Float32Array} window
 * @param {number} count
 * @returns {void}
 */
function sortWindow(window, count) {
  for (let index = 1; index < count; index += 1) {
    const value = window[index] ?? 0
    let cursor = index - 1

    while (cursor >= 0 && (window[cursor] ?? 0) > value) {
      window[cursor + 1] = window[cursor] ?? 0
      cursor -= 1
    }

    window[cursor + 1] = value
  }
}

/**
 * 3x3 median of each ab plane at the model side. Removes isolated specks
 * before the resize spreads them into blotches.
 * @param {{ data: Float32Array, width: number, height: number }} params
 * @returns {Float32Array}
 */
function medianAb(params) {
  const { data, width, height } = params
  const out = new Float32Array(data.length)
  const window = new Float32Array(9)

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      for (let channel = 0; channel < 2; channel += 1) {
        const count = fillMedianWindow(data, width, height, x, y, channel, window)

        sortWindow(window, count)
        out[(y * width + x) * 2 + channel] = window[count >> 1] ?? 0
      }
    }
  }

  return out
}

const GUIDE_RADIUS = 2
const GUIDE_SPATIAL_SIGMA = 1.2
const GUIDE_RANGE_SIGMA = 16

/**
 * @returns {{ side: number, spatial: Float32Array, range: Float32Array }}
 */
function guideWeights() {
  const side = GUIDE_RADIUS * 2 + 1
  const spatial = new Float32Array(side * side)
  const range = new Float32Array(256)

  for (let dy = -GUIDE_RADIUS; dy <= GUIDE_RADIUS; dy += 1) {
    for (let dx = -GUIDE_RADIUS; dx <= GUIDE_RADIUS; dx += 1) {
      spatial[(dy + GUIDE_RADIUS) * side + dx + GUIDE_RADIUS] = Math.exp(
        -(dx * dx + dy * dy) / (2 * GUIDE_SPATIAL_SIGMA * GUIDE_SPATIAL_SIGMA),
      )
    }
  }

  for (let value = 0; value < range.length; value += 1) {
    range[value] = Math.exp(-(value * value) / (2 * GUIDE_RANGE_SIGMA * GUIDE_RANGE_SIGMA))
  }

  return { side, spatial, range }
}

/**
 * @typedef {object} GuidedContext
 * @property {Float32Array} a
 * @property {Float32Array} b
 * @property {Float32Array} guide
 * @property {Float32Array} spatial
 * @property {Float32Array} range
 * @property {number} width
 * @property {number} height
 * @property {number} side
 * @property {Float32Array} out
 * @property {number} outWidth
 */

/**
 * Computes one guided output pixel.
 * @param {GuidedContext} ctx
 * @param {number} x
 * @param {number} y
 * @param {number} centerX
 * @param {number} centerY
 * @param {number} guideValue
 * @returns {void}
 */
function guidedPixel(ctx, x, y, centerX, centerY, guideValue) {
  const { a, b, guide, spatial, range, width, height, side, out, outWidth } = ctx
  let sumA = 0
  let sumB = 0
  let sumWeight = 0

  for (let dy = -GUIDE_RADIUS; dy <= GUIDE_RADIUS; dy += 1) {
    const qy = Math.min(Math.max(centerY + dy, 0), height - 1)

    for (let dx = -GUIDE_RADIUS; dx <= GUIDE_RADIUS; dx += 1) {
      const qx = Math.min(Math.max(centerX + dx, 0), width - 1)
      const difference = Math.round(Math.abs(guideValue - (guide[qy * width + qx] ?? 0)))
      const weight =
        (spatial[(dy + GUIDE_RADIUS) * side + dx + GUIDE_RADIUS] ?? 0) * (range[difference] ?? 0)
      const index = qy * width + qx

      sumA += weight * (a[index] ?? 0)
      sumB += weight * (b[index] ?? 0)
      sumWeight += weight
    }
  }

  const target = (y * outWidth + x) * 2
  const fallback = centerY * width + centerX

  if (sumWeight > 0) {
    out[target] = sumA / sumWeight
    out[target + 1] = sumB / sumWeight
    return
  }

  out[target] = valueAt(a, fallback)
  out[target + 1] = valueAt(b, fallback)
}

/**
 * Joint bilateral upsample of ab with the source L as the guide. Low-res
 * samples across a strong L edge get near-zero weight, so chroma stops
 * bleeding over the edge while flat regions keep their bilinear shape.
 * @param {{ data: Float32Array, width: number, height: number, l: Uint8Array | Uint8ClampedArray, outWidth: number, outHeight: number }} params
 * @returns {Float32Array}
 */
function upsampleAbGuided(params) {
  const { data, width, height, l, outWidth, outHeight } = params
  const lowCount = width * height
  const a = new Float32Array(lowCount)
  const b = new Float32Array(lowCount)

  for (let index = 0; index < lowCount; index += 1) {
    a[index] = data[index * 2] ?? 0
    b[index] = data[index * 2 + 1] ?? 0
  }

  const lFull = Float32Array.from(l)
  const guide = resizePlane(lFull, outWidth, outHeight, width, height)
  const { side, spatial, range } = guideWeights()
  const scaleX = width / outWidth
  const scaleY = height / outHeight
  const out = new Float32Array(outWidth * outHeight * 2)
  const ctx = { a, b, guide, spatial, range, width, height, side, out, outWidth }

  for (let y = 0; y < outHeight; y += 1) {
    const sourceY = Math.min(Math.max((y + 0.5) * scaleY - 0.5, 0), height - 1)
    const centerY = Math.round(sourceY)

    for (let x = 0; x < outWidth; x += 1) {
      const sourceX = Math.min(Math.max((x + 0.5) * scaleX - 0.5, 0), width - 1)
      const centerX = Math.round(sourceX)
      const guideValue = lFull[y * outWidth + x] ?? 0

      guidedPixel(ctx, x, y, centerX, centerY, guideValue)
    }
  }

  return out
}

const CHROMA_KNEE = 45
const CHROMA_SPAN = 45

/**
 * Soft knee on chroma, in place. The reference fixtures sit at p90 46 to 49
 * and p99 63 to 82, so 45 with a 45 span tames the tail without a hard clamp.
 * @param {Float32Array} data
 */
function softLimitChroma(data) {
  for (let index = 0; index < data.length / 2; index += 1) {
    const a = data[index * 2] ?? 0
    const b = data[index * 2 + 1] ?? 0
    const chroma = Math.hypot(a, b)

    if (chroma <= CHROMA_KNEE) {
      continue
    }

    const over = chroma - CHROMA_KNEE
    const scale = (CHROMA_KNEE + over / (1 + over / CHROMA_SPAN)) / chroma

    data[index * 2] = a * scale
    data[index * 2 + 1] = b * scale
  }
}

/**
 * Runs the chroma cleanup chain on a predicted ab plane.
 * @param {{ data: Float32Array, width: number, height: number, l: Uint8Array | Uint8ClampedArray, outWidth: number, outHeight: number }} params
 * @returns {Float32Array}
 */
export function cleanAb(params) {
  const { data, width, height, l, outWidth, outHeight } = params
  const cleaned = medianAb({ data, width, height })
  const resized = upsampleAbGuided({ data: cleaned, width, height, l, outWidth, outHeight })

  softLimitChroma(resized)

  return resized
}
