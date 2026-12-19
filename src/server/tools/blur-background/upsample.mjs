// @ts-check

/**
 * Joint bilateral upsample of one depth plane, guided by the source luminance.
 * Edges in the guide win over the linear position, so object borders stay sharp.
 * The colorize path applies the same idea to two chroma planes with its own
 * constants, which is why this stays a single-plane depth helper.
 */

const GUIDE_RADIUS = 2
const SPATIAL_SIGMA = 1.4
const RANGE_SIGMA = 24
const RANGE_WEIGHTS = buildRangeWeights()

/**
 * @returns {Float32Array}
 */
function buildRangeWeights() {
  const weights = new Float32Array(256)

  for (let index = 0; index < 256; index += 1) {
    weights[index] = Math.exp(-(index * index) / (2 * RANGE_SIGMA * RANGE_SIGMA))
  }

  return weights
}

/**
 * @returns {Float32Array}
 */
function buildSpatialWeights() {
  const side = GUIDE_RADIUS * 2 + 1
  const weights = new Float32Array(side * side)
  const denominator = 2 * SPATIAL_SIGMA * SPATIAL_SIGMA

  for (let y = -GUIDE_RADIUS; y <= GUIDE_RADIUS; y += 1) {
    for (let x = -GUIDE_RADIUS; x <= GUIDE_RADIUS; x += 1) {
      weights[(y + GUIDE_RADIUS) * side + (x + GUIDE_RADIUS)] = Math.exp(
        -(x * x + y * y) / denominator,
      )
    }
  }

  return weights
}

const SPATIAL_WEIGHTS = buildSpatialWeights()
const SPATIAL_SIDE = GUIDE_RADIUS * 2 + 1

/**
 * @param {number} value
 * @param {number} min
 * @param {number} max
 * @returns {number}
 */
function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value))
}

/**
 * Nearest sample of the guide at the low map's sample centers.
 * Nearest keeps edges crisp. A bilinear probe would average both sides at an
 * edge and flatten the very weights the filter needs.
 * @param {Float32Array} source
 * @param {number} fromWidth
 * @param {number} fromHeight
 * @param {number} toWidth
 * @param {number} toHeight
 * @returns {Float32Array}
 */
function sampleNearest(source, fromWidth, fromHeight, toWidth, toHeight) {
  const out = new Float32Array(toWidth * toHeight)
  const scaleX = fromWidth / toWidth
  const scaleY = fromHeight / toHeight

  for (let y = 0; y < toHeight; y += 1) {
    const sourceY = clamp(Math.round((y + 0.5) * scaleY - 0.5), 0, fromHeight - 1)

    for (let x = 0; x < toWidth; x += 1) {
      const sourceX = clamp(Math.round((x + 0.5) * scaleX - 0.5), 0, fromWidth - 1)

      out[y * toWidth + x] = source[sourceY * fromWidth + sourceX] ?? 0
    }
  }

  return out
}

/**
 * @param {Float32Array} data
 * @param {Float32Array} guideLow
 * @param {number} width
 * @param {number} height
 * @param {number} baseX
 * @param {number} baseY
 * @param {number} guideValue
 * @returns {number}
 */
function guidedDepthValue(data, guideLow, width, height, baseX, baseY, guideValue) {
  let accum = 0
  let total = 0

  for (let dy = -GUIDE_RADIUS; dy <= GUIDE_RADIUS; dy += 1) {
    const sourceY = clamp(baseY + dy, 0, height - 1)

    for (let dx = -GUIDE_RADIUS; dx <= GUIDE_RADIUS; dx += 1) {
      const sourceX = clamp(baseX + dx, 0, width - 1)
      const sourceIndex = sourceY * width + sourceX
      const diff = Math.abs(guideValue - (guideLow[sourceIndex] ?? 0))
      const weight =
        (SPATIAL_WEIGHTS[(dy + GUIDE_RADIUS) * SPATIAL_SIDE + (dx + GUIDE_RADIUS)] ?? 0) *
        (RANGE_WEIGHTS[Math.round(diff)] ?? 0)

      accum += weight * (data[sourceIndex] ?? 0)
      total += weight
    }
  }

  return total > 0 ? accum / total : (data[baseY * width + baseX] ?? 0)
}

/**
 * @param {{ depth: { data: Float32Array, width: number, height: number }, guide: Uint8Array, outWidth: number, outHeight: number }} params
 * @returns {Float32Array}
 */
export function upsampleDepth(params) {
  const { depth, guide, outWidth, outHeight } = params
  const { data, width, height } = depth
  const guideLow = sampleNearest(Float32Array.from(guide), outWidth, outHeight, width, height)
  const out = new Float32Array(outWidth * outHeight)
  const scaleX = width / outWidth
  const scaleY = height / outHeight

  for (let y = 0; y < outHeight; y += 1) {
    const centerY = clamp((y + 0.5) * scaleY - 0.5, 0, height - 1)
    const baseY = Math.round(centerY)

    for (let x = 0; x < outWidth; x += 1) {
      const centerX = clamp((x + 0.5) * scaleX - 0.5, 0, width - 1)
      const baseX = Math.round(centerX)
      const guideValue = guide[y * outWidth + x] ?? 0

      out[y * outWidth + x] = guidedDepthValue(
        data,
        guideLow,
        width,
        height,
        baseX,
        baseY,
        guideValue,
      )
    }
  }

  return out
}
