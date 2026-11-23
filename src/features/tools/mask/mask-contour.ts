import { isNil } from 'lodash-es'

import { type ContourPoint, traceContours } from './mask-contour-trace'

interface DistanceParams {
  point: ContourPoint
  start: ContourPoint
  end: ContourPoint
}

function signedArea(points: ContourPoint[]): number {
  let sum = 0

  for (let index = 0; index < points.length; index += 1) {
    const point = points[index]
    const next = points[(index + 1) % points.length]

    if (isNil(point) || isNil(next)) {
      continue
    }

    sum += point.x * next.y - next.x * point.y
  }

  return sum / 2
}

function perpendicularDistance(params: DistanceParams): number {
  const { point, start, end } = params
  const dx = end.x - start.x
  const dy = end.y - start.y
  const length = Math.hypot(dx, dy)

  if (length === 0) {
    return Math.hypot(point.x - start.x, point.y - start.y)
  }

  return Math.abs(dy * point.x - dx * point.y + end.x * start.y - end.y * start.x) / length
}

interface SimplifyParams {
  points: readonly ContourPoint[]
  epsilon: number
}

function simplifyStep(params: SimplifyParams): ContourPoint[] {
  const { points, epsilon } = params

  if (points.length < 3) {
    return [...points]
  }

  const first = points[0]
  const last = points.at(-1)

  if (isNil(first) || isNil(last)) {
    return [...points]
  }

  let farthest = 0
  let splitAt = 0

  for (let cursor = 1; cursor < points.length - 1; cursor += 1) {
    const point = points[cursor]

    if (isNil(point)) {
      continue
    }

    const distance = perpendicularDistance({ point, start: first, end: last })

    if (distance > farthest) {
      farthest = distance
      splitAt = cursor
    }
  }

  if (farthest <= epsilon) {
    return [first, last]
  }

  const left = simplifyStep({ points: points.slice(0, splitAt + 1), epsilon })
  const right = simplifyStep({ points: points.slice(splitAt), epsilon })

  return [...left.slice(0, -1), ...right]
}

/**
 * Ramer-Douglas-Peucker, closed loop kept closed.
 */
export function simplifyContour(points: ContourPoint[], epsilon: number): ContourPoint[] {
  if (points.length < 4) {
    return points
  }

  const first = points[0]

  if (isNil(first)) {
    return points
  }

  const simplified = simplifyStep({ points: [...points, first], epsilon })

  return simplified.slice(0, -1)
}

interface MaskContoursParams {
  mask: Uint8Array
  width: number
  height: number
  epsilon: number
}

/**
 * Outer contours of a mask, simplified and sampled at display resolution.
 */
export function maskContours(params: MaskContoursParams): ContourPoint[][] {
  const { mask, width, height, epsilon } = params
  const step = Math.max(1, Math.floor(Math.max(width, height) / 720))
  const loops = traceContours({ mask, width, height, step })
  const contours: ContourPoint[][] = []

  for (const loop of loops) {
    const area = Math.abs(signedArea(loop))

    if (area <= step * step) {
      continue
    }

    contours.push(simplifyContour(loop, epsilon))
  }

  return contours
}

/**
 * SVG path for one closed contour.
 */
export function contourPath(points: ContourPoint[]): string {
  const commands = points.map((point, index) => {
    const command = index === 0 ? 'M' : 'L'

    return `${command}${point.x.toFixed(1)} ${point.y.toFixed(1)}`
  })

  return `${commands.join(' ')} Z`
}
