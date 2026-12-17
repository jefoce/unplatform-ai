// @ts-check
import { clampByte } from '../onnx/image-bytes.mjs'

/**
 * D65 reference white in the 0..100 XYZ scale linearize returns.
 */
const WHITE = { x: 95.047, y: 100, z: 108.883 }

/**
 * @typedef {object} RgbaImage
 * @property {number} width
 * @property {number} height
 * @property {Uint8ClampedArray} data
 */

/**
 * @typedef {object} LabImage
 * @property {number} width
 * @property {number} height
 * @property {Uint8ClampedArray} data
 */

/**
 * L stays a byte, ab keeps the model's Lab units until the final RGB step.
 * @typedef {object} LabFloatImage
 * @property {number} width
 * @property {number} height
 * @property {Float32Array} data
 */

/**
 * @param {number} channel
 * @returns {number}
 */
function linearize(channel) {
  const value = channel / 255

  if (value <= 0.04045) {
    return (value / 12.92) * 100
  }

  return ((value + 0.055) / 1.055) ** 2.4 * 100
}

/**
 * @param {number} t
 * @returns {number}
 */
function labF(t) {
  const delta = 6 / 29
  const cube = delta ** 3

  if (t > cube) {
    return Math.cbrt(t)
  }

  return t / (3 * delta * delta) + 4 / 29
}

/**
 * @param {RgbaImage} image
 * @returns {LabImage}
 */
export function rgbaToLab(image) {
  const data = new Uint8ClampedArray(image.width * image.height * 3)

  for (let index = 0; index < image.width * image.height; index += 1) {
    const source = index * 4
    const r = linearize(image.data[source] ?? 0)
    const g = linearize(image.data[source + 1] ?? 0)
    const b = linearize(image.data[source + 2] ?? 0)
    const xyz = {
      x: r * 0.4124564 + g * 0.3575761 + b * 0.1804375,
      y: r * 0.2126729 + g * 0.7151522 + b * 0.072175,
      z: r * 0.0193339 + g * 0.119192 + b * 0.9503041,
    }
    const fx = labF(xyz.x / WHITE.x)
    const fy = labF(xyz.y / WHITE.y)
    const fz = labF(xyz.z / WHITE.z)
    const target = index * 3

    data[target] = clampByte(((116 * fy - 16) / 100) * 255)
    data[target + 1] = clampByte(500 * (fx - fy) + 128)
    data[target + 2] = clampByte(200 * (fy - fz) + 128)
  }

  return { width: image.width, height: image.height, data }
}

/**
 * L plane of one image in Lab units.
 * @param {RgbaImage} image
 * @returns {Uint8Array}
 */
export function lChannel(image) {
  const lab = rgbaToLab(image)
  const l = new Uint8Array(image.width * image.height)

  for (let index = 0; index < l.length; index += 1) {
    l[index] = lab.data[index * 3] ?? 0
  }

  return l
}

/**
 * Neutral gray the model sees: the source luminance under a=b=0, the same
 * frame the reference path rebuilds from (L, 0, 0). It stays float so the
 * model input is not quantized before the tensor.
 * @param {RgbaImage} image
 * @returns {Float32Array}
 */
function neutralGray(image) {
  const data = new Float32Array(image.width * image.height * 3)

  for (let index = 0; index < image.width * image.height; index += 1) {
    const source = index * 4
    const r = linearize(image.data[source] ?? 0)
    const g = linearize(image.data[source + 1] ?? 0)
    const b = linearize(image.data[source + 2] ?? 0)
    const y = r * 0.2126729 + g * 0.7151522 + b * 0.072175
    const value = delinearizeUnit(y)
    const target = index * 3

    data[target] = value
    data[target + 1] = value
    data[target + 2] = value
  }

  return data
}

/**
 * @param {number} t
 * @returns {number}
 */
function inverseF(t) {
  const delta = 6 / 29

  if (t > delta) {
    return t ** 3
  }

  return 3 * delta * delta * (t - 4 / 29)
}

/**
 * @param {number} value
 * @returns {number}
 */
function delinearizeUnit(value) {
  const channel = value / 100

  if (channel <= 0.0031308) {
    return channel * 12.92
  }

  return 1.055 * channel ** (1 / 2.4) - 0.055
}

/**
 * @param {number} value
 * @returns {number}
 */
function delinearize(value) {
  return clampByte(delinearizeUnit(value) * 255)
}

/**
 * @param {LabFloatImage} image
 * @returns {RgbaImage}
 */
function labToRgba(image) {
  const data = new Uint8ClampedArray(image.width * image.height * 4)

  for (let index = 0; index < image.width * image.height; index += 1) {
    const source = index * 3
    const fy = (((image.data[source] ?? 0) / 255) * 100 + 16) / 116
    const fx = fy + (image.data[source + 1] ?? 0) / 500
    const fz = fy - (image.data[source + 2] ?? 0) / 200
    const xyz = {
      x: WHITE.x * inverseF(fx),
      y: WHITE.y * inverseF(fy),
      z: WHITE.z * inverseF(fz),
    }
    const target = index * 4

    data[target] = delinearize(xyz.x * 3.2404542 - xyz.y * 1.5371385 - xyz.z * 0.4985314)
    data[target + 1] = delinearize(-xyz.x * 0.969266 + xyz.y * 1.8760108 + xyz.z * 0.041556)
    data[target + 2] = delinearize(xyz.x * 0.0556434 - xyz.y * 0.2040259 + xyz.z * 1.0572252)
    data[target + 3] = 255
  }

  return { width: image.width, height: image.height, data }
}

/**
 * @param {{ width: number, height: number, l: Uint8Array | Uint8ClampedArray, ab: Float32Array }} params
 * @returns {LabFloatImage}
 */
export function joinLab(params) {
  const { width, height, l, ab } = params
  const data = new Float32Array(width * height * 3)

  for (let index = 0; index < width * height; index += 1) {
    data[index * 3] = l[index] ?? 0
    data[index * 3 + 1] = ab[index * 2] ?? 0
    data[index * 3 + 2] = ab[index * 2 + 1] ?? 0
  }

  return { width, height, data }
}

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
function resizePlane(src, width, height, outWidth, outHeight) {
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
 * Resamples the neutral gray to the model side with the same bilinear
 * mapping the reference path uses. sharp resamples in bytes with its own
 * kernel and the chroma drifts from the reference at every edge.
 * @param {Float32Array} data
 * @param {number} width
 * @param {number} height
 * @param {number} outWidth
 * @param {number} outHeight
 * @returns {Float32Array}
 */
function resizeGray(data, width, height, outWidth, outHeight) {
  const plane = width * height
  const out = new Float32Array(outWidth * outHeight * 3)

  for (let channel = 0; channel < 3; channel += 1) {
    const source = new Float32Array(plane)

    for (let index = 0; index < plane; index += 1) {
      source[index] = data[index * 3 + channel] ?? 0
    }

    const resized = resizePlane(source, width, height, outWidth, outHeight)

    for (let index = 0; index < resized.length; index += 1) {
      out[index * 3 + channel] = resized[index] ?? 0
    }
  }

  return out
}

/**
 * Resizes the interleaved ab planes in float. Bytes would quantize and
 * clamp the model's negative chroma before the Lab to RGB step.
 * @param {{ data: Float32Array, width: number, height: number, outWidth: number, outHeight: number }} params
 * @returns {Float32Array}
 */
export function resizeAb(params) {
  const { data, width, height, outWidth, outHeight } = params
  const plane = width * height
  const a = new Float32Array(plane)
  const b = new Float32Array(plane)

  for (let index = 0; index < plane; index += 1) {
    a[index] = data[index * 2] ?? 0
    b[index] = data[index * 2 + 1] ?? 0
  }

  const resizedA = resizePlane(a, width, height, outWidth, outHeight)
  const resizedB = resizePlane(b, width, height, outWidth, outHeight)
  const out = new Float32Array(outWidth * outHeight * 2)

  for (let index = 0; index < outWidth * outHeight; index += 1) {
    out[index * 2] = resizedA[index] ?? 0
    out[index * 2 + 1] = resizedB[index] ?? 0
  }

  return out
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
        let count = 0

        for (let dy = -1; dy <= 1; dy += 1) {
          const qy = Math.min(Math.max(y + dy, 0), height - 1)

          for (let dx = -1; dx <= 1; dx += 1) {
            const qx = Math.min(Math.max(x + dx, 0), width - 1)

            window[count] = data[(qy * width + qx) * 2 + channel] ?? 0
            count += 1
          }
        }

        for (let index = 1; index < count; index += 1) {
          const value = window[index] ?? 0
          let cursor = index - 1

          while (cursor >= 0 && (window[cursor] ?? 0) > value) {
            window[cursor + 1] = window[cursor] ?? 0
            cursor -= 1
          }

          window[cursor + 1] = value
        }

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
  const side = GUIDE_RADIUS * 2 + 1
  const spatial = new Float32Array(side * side)
  const range = new Float32Array(256)
  const scaleX = width / outWidth
  const scaleY = height / outHeight
  const out = new Float32Array(outWidth * outHeight * 2)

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

  for (let y = 0; y < outHeight; y += 1) {
    const sourceY = Math.min(Math.max((y + 0.5) * scaleY - 0.5, 0), height - 1)
    const centerY = Math.round(sourceY)

    for (let x = 0; x < outWidth; x += 1) {
      const sourceX = Math.min(Math.max((x + 0.5) * scaleX - 0.5, 0), width - 1)
      const centerX = Math.round(sourceX)
      const guideValue = lFull[y * outWidth + x] ?? 0
      let sumA = 0
      let sumB = 0
      let sumWeight = 0

      for (let dy = -GUIDE_RADIUS; dy <= GUIDE_RADIUS; dy += 1) {
        const qy = Math.min(Math.max(centerY + dy, 0), height - 1)

        for (let dx = -GUIDE_RADIUS; dx <= GUIDE_RADIUS; dx += 1) {
          const qx = Math.min(Math.max(centerX + dx, 0), width - 1)
          const difference = Math.round(Math.abs(guideValue - (guide[qy * width + qx] ?? 0)))
          const weight =
            (spatial[(dy + GUIDE_RADIUS) * side + dx + GUIDE_RADIUS] ?? 0) *
            (range[difference] ?? 0)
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
      } else {
        out[target] = a[fallback] ?? 0
        out[target + 1] = b[fallback] ?? 0
      }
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
  let head = 0
  let tail = 0

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = y * width + x
      const left = l[y * width + Math.max(0, x - 1)] ?? 0
      const right = l[y * width + Math.min(width - 1, x + 1)] ?? 0
      const up = l[Math.max(0, y - 1) * width + x] ?? 0
      const down = l[Math.min(height - 1, y + 1) * width + x] ?? 0
      const isEdge =
        Math.abs(right - left) >= HALO_EDGE_THRESHOLD || Math.abs(down - up) >= HALO_EDGE_THRESHOLD

      if (isEdge) {
        distance[index] = 0
        queue[tail] = index
        tail += 1
      }
    }
  }

  while (head < tail) {
    const index = queue[head] ?? 0
    const depth = distance[index] ?? 0

    head += 1

    if (depth >= HALO_FAR_MAX) {
      continue
    }

    const x = index % width
    const y = (index - x) / width
    const neighbours = [
      x > 0 ? index - 1 : -1,
      x < width - 1 ? index + 1 : -1,
      y > 0 ? index - width : -1,
      y < height - 1 ? index + width : -1,
    ]

    for (const neighbour of neighbours) {
      if (neighbour >= 0 && (distance[neighbour] ?? -1) < 0) {
        distance[neighbour] = depth + 1
        queue[tail] = neighbour
        tail += 1
      }
    }
  }

  return distance
}

/**
 * Chroma magnitude sqrt(a^2 + b^2) per pixel from a Lab byte image.
 * @param {LabImage} image
 * @returns {Float32Array}
 */
function chromaMagnitudes(image) {
  const count = image.width * image.height
  const out = new Float32Array(count)

  for (let index = 0; index < count; index += 1) {
    const a = (image.data[index * 3 + 1] ?? 128) - 128
    const b = (image.data[index * 3 + 2] ?? 128) - 128

    out[index] = Math.hypot(a, b)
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

  if (sorted.length === 0) {
    return 0
  }

  sorted.sort()

  const rank = Math.min(sorted.length - 1, Math.max(0, Math.round(fraction * (sorted.length - 1))))

  return sorted[rank] ?? 0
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
  let nearSum = 0
  let nearCount = 0
  let farSum = 0
  let farCount = 0

  for (let index = 0; index < count; index += 1) {
    const a = (data[index * 3 + 1] ?? 128) - 128
    const b = (data[index * 3 + 2] ?? 128) - 128
    const chroma = Math.hypot(a, b)
    const depth = distance[index] ?? -1

    if (depth >= 0 && depth <= HALO_NEAR_RADIUS) {
      nearSum += chroma
      nearCount += 1
    } else if (depth >= HALO_FAR_MIN && depth <= HALO_FAR_MAX) {
      farSum += chroma
      farCount += 1
    }
  }

  if (nearCount === 0 || farCount === 0) {
    return 1
  }

  const far = farSum / farCount

  if (far === 0) {
    return nearSum === 0 ? 1 : Infinity
  }

  return nearSum / nearCount / far
}

/**
 * Joins the source L with a predicted ab plane after a 3x3 median, a joint
 * bilateral upsample guided by L, and a soft chroma limit. The source Lab L
 * byte is preserved. Recomputed luma may drift when strong chroma clips.
 * @param {{ width: number, height: number, l: Uint8Array | Uint8ClampedArray, ab: { width: number, height: number, data: Float32Array } }} params
 * @returns {Promise<RgbaImage>}
 */
export async function colorizeFromAb(params) {
  const { width, height, l, ab } = params
  const cleaned = medianAb({ data: ab.data, width: ab.width, height: ab.height })
  const resized = upsampleAbGuided({
    data: cleaned,
    width: ab.width,
    height: ab.height,
    l,
    outWidth: width,
    outHeight: height,
  })

  softLimitChroma(resized)

  return labToRgba(joinLab({ width, height, l, ab: resized }))
}

/**
 * Runs the color model over the neutral gray the source L describes and
 * joins the predicted chroma.
 * @param {{ image: RgbaImage, modelSide: number }} params
 * @param {(gray: { width: number, height: number, data: Float32Array }) => Promise<{ width: number, height: number, data: Float32Array }>} predict
 * @returns {Promise<RgbaImage>}
 */
export async function colorizeRgba(params, predict) {
  const { image, modelSide } = params
  const l = lChannel(image)
  const gray = {
    width: modelSide,
    height: modelSide,
    data: resizeGray(neutralGray(image), image.width, image.height, modelSide, modelSide),
  }
  const predicted = await predict(gray)

  return colorizeFromAb({ width: image.width, height: image.height, l, ab: predicted })
}
