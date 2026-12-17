import 'server-only'

import type { RgbaImage } from './image'

export interface Point {
  x: number
  y: number
}

/**
 * Similarity map with a 2x2 rotation block and translation.
 * Four unknowns, so two point pairs are enough to solve it.
 */
export interface Similarity {
  a: number
  b: number
  tx: number
  ty: number
}

/**
 * FFHQ 512 five point template.
 * The exact numbers come from facexlib
 * `facexlib/utils/face_restoration_helper.py` (`face_template`).
 */
export const FFHQ_TEMPLATE: readonly Point[] = [
  { x: 192.98138, y: 239.94708 },
  { x: 318.90277, y: 240.1936 },
  { x: 256.63416, y: 314.01935 },
  { x: 201.26117, y: 371.41043 },
  { x: 313.08905, y: 371.15118 },
]

export interface SimilarityParams {
  source: readonly Point[]
  target: readonly Point[]
}

export interface WarpParams {
  image: RgbaImage
  width: number
  height: number
  transform: Similarity
}

/**
 * Map one point through a similarity.
 */
export function applySimilarity(point: Point, transform: Similarity): Point {
  const { a, b, tx, ty } = transform
  const { x, y } = point

  return { x: a * x - b * y + tx, y: b * x + a * y + ty }
}

/**
 * Inverse of a similarity.
 * The rotation part of a similarity is `s * R`, so its inverse is the
 * transpose over the squared length.
 */
export function invertSimilarity(transform: Similarity): Similarity {
  const { a, b, tx, ty } = transform
  const length = a * a + b * b

  if (length === 0) {
    throw new Error('Cannot invert a zero similarity')
  }

  const scale = 1 / length

  return {
    a: a * scale,
    b: -b * scale,
    tx: (-a * tx - b * ty) * scale,
    ty: (b * tx - a * ty) * scale,
  }
}

/**
 * Least squares similarity from source points to target points.
 * Closed form for a rotation plus uniform scale, so five landmarks fit
 * in one pass. facexlib estimates the same map with OpenCV.
 */
export function solveSimilarity(params: SimilarityParams): Similarity {
  const { source, target } = params

  if (source.length !== target.length || source.length < 2) {
    throw new Error('Similarity needs two or more point pairs')
  }

  const count = source.length
  let sourceX = 0
  let sourceY = 0
  let targetX = 0
  let targetY = 0

  for (const [index, point] of source.entries()) {
    const pair = target[index] ?? point

    sourceX += point.x
    sourceY += point.y
    targetX += pair.x
    targetY += pair.y
  }

  sourceX /= count
  sourceY /= count
  targetX /= count
  targetY /= count

  let norm = 0
  let along = 0
  let cross = 0

  for (const [index, point] of source.entries()) {
    const pair = target[index] ?? point
    const px = point.x - sourceX
    const py = point.y - sourceY
    const qx = pair.x - targetX
    const qy = pair.y - targetY

    norm += px * px + py * py
    along += qx * px + qy * py
    cross += qy * px - qx * py
  }

  if (norm < 1e-9) {
    throw new Error('Similarity needs points that are not all the same')
  }

  const a = along / norm
  const b = cross / norm

  return {
    a,
    b,
    tx: targetX - (a * sourceX - b * sourceY),
    ty: targetY - (b * sourceX + a * sourceY),
  }
}

export interface SampleChannelParams {
  image: RgbaImage
  x: number
  y: number
  channel: number
}

export function sampleChannel(params: SampleChannelParams): number {
  const { image, x, y, channel } = params
  const left = Math.floor(x)
  const top = Math.floor(y)
  const right = Math.min(image.width - 1, left + 1)
  const bottom = Math.min(image.height - 1, top + 1)
  const fx = x - left
  const fy = y - top
  const clampedLeft = Math.max(0, Math.min(image.width - 1, left))
  const clampedTop = Math.max(0, Math.min(image.height - 1, top))

  const sample = (px: number, py: number): number => {
    return image.data[(py * image.width + px) * 4 + channel] ?? 0
  }

  const topValue = sample(clampedLeft, clampedTop) * (1 - fx) + sample(right, clampedTop) * fx
  const bottomValue = sample(clampedLeft, bottom) * (1 - fx) + sample(right, bottom) * fx

  return topValue * (1 - fy) + bottomValue * fy
}

export interface SampleChannelAreaParams extends SampleChannelParams {
  footprint: number
}

/**
 * Average bilinear samples over a square footprint.
 * A downscale folds high frequencies into a visible grid, the box removes them.
 */
export function sampleChannelArea(params: SampleChannelAreaParams): number {
  const { image, x, y, channel, footprint } = params

  if (footprint <= 1) {
    return sampleChannel({ image, x, y, channel })
  }

  const steps = Math.min(8, Math.ceil(footprint))
  const step = footprint / steps
  const start = -footprint / 2 + step / 2
  let total = 0

  for (let row = 0; row < steps; row += 1) {
    for (let column = 0; column < steps; column += 1) {
      total += sampleChannel({
        image,
        x: x + start + column * step,
        y: y + start + row * step,
        channel,
      })
    }
  }

  return total / (steps * steps)
}

/**
 * Footprint in source pixels for one target pixel.
 * Doubled when the map shrinks, so the box null sits at the target Nyquist.
 */
export function samplingFootprint(transform: Similarity): number {
  const scale = Math.hypot(transform.a, transform.b)

  if (scale <= 1) {
    return 1
  }

  return 2 * scale
}

/**
 * Warp an image into a fixed box through a source-coordinate map.
 * Every output pixel asks the map where it came from in the source.
 */
export function warpSimilarity(params: WarpParams): RgbaImage {
  const { image, width, height, transform } = params
  const data = new Uint8ClampedArray(width * height * 4)
  const footprint = samplingFootprint(transform)

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const source = applySimilarity({ x, y }, transform)
      const index = (y * width + x) * 4

      if (
        source.x < 0 ||
        source.y < 0 ||
        source.x > image.width - 1 ||
        source.y > image.height - 1
      ) {
        continue
      }

      for (let channel = 0; channel < 4; channel += 1) {
        data[index + channel] = Math.round(
          sampleChannelArea({ image, x: source.x, y: source.y, channel, footprint }),
        )
      }
    }
  }

  return { width, height, data }
}
