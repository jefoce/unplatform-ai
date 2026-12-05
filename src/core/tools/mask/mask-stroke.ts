import { clamp, isEmpty, isNil } from 'lodash-es'

import { MASK_BRUSH_MAX_RADIUS_PX, MASK_BRUSH_MIN_RADIUS_PX } from '../../constants'
import { assertMaskSize, type MaskBuffer } from './mask-ops'
import { clipMaskRect, type MaskRect, unionMaskRects } from './mask-region'
import { applyMaskStamp, getMaskStamp } from './mask-stamp'
import { createMaskRecorder, type MaskDelta } from './undo-stack'

export interface MaskPoint {
  x: number
  y: number
}

export interface MaskStrokeParams extends MaskBuffer {
  points: readonly MaskPoint[]
  radius: number
  hardness: number
  isErase: boolean
}

export interface MaskStrokeSessionParams extends MaskBuffer {
  radius: number
  hardness: number
  isErase: boolean
}

export interface MaskStrokeSession {
  dab(point: MaskPoint): MaskRect | null
  extend(point: MaskPoint): MaskRect | null
  finish(): MaskDelta | null
}

interface StrokeDabParams {
  points: readonly MaskPoint[]
  spacing: number
}

interface InterpolateParams {
  from: MaskPoint
  to: MaskPoint
  ratio: number
}

const STEP_DIVISOR = 4

function brushRadius(radius: number): number {
  if (!Number.isFinite(radius)) {
    return MASK_BRUSH_MIN_RADIUS_PX
  }

  return Math.round(clamp(radius, MASK_BRUSH_MIN_RADIUS_PX, MASK_BRUSH_MAX_RADIUS_PX))
}

function interpolate(params: InterpolateParams): MaskPoint {
  const { from, to, ratio } = params

  return { x: from.x + (to.x - from.x) * ratio, y: from.y + (to.y - from.y) * ratio }
}

function unionInto(current: MaskRect | null, next: MaskRect | null): MaskRect | null {
  if (isNil(next)) {
    return current
  }

  if (isNil(current)) {
    return next
  }

  return unionMaskRects(current, next)
}

/**
 * Paints the first point, then one dab every spacing pixels.
 * The remainder carries across pushes so slow moves stay evenly spaced.
 */
export interface StrokeSpacer {
  reset(point: MaskPoint): MaskPoint[]
  push(point: MaskPoint): MaskPoint[]
}

export function createStrokeSpacer(spacing: number): StrokeSpacer {
  const step = Math.max(1, spacing)
  let last: MaskPoint | null = null
  let carried = 0

  function reset(point: MaskPoint): MaskPoint[] {
    last = point
    carried = 0

    return [point]
  }

  function push(point: MaskPoint): MaskPoint[] {
    if (isNil(last)) {
      return reset(point)
    }

    const from = last
    const distance = Math.hypot(point.x - from.x, point.y - from.y)

    if (distance === 0) {
      return []
    }

    let travelled = step - carried
    const points: MaskPoint[] = []

    while (travelled <= distance) {
      points.push(interpolate({ from, to: point, ratio: travelled / distance }))
      travelled += step
    }

    carried = distance - (travelled - step)
    last = point

    return points
  }

  return { reset, push }
}

/**
 * Dab positions for a whole stroke, including the final point.
 * Shared by the display stroke and the worker raster so both agree.
 */
export function strokeDabs(params: StrokeDabParams): MaskPoint[] {
  const { points, spacing } = params
  const first = points[0]

  if (isNil(first)) {
    return []
  }

  const spacer = createStrokeSpacer(spacing)
  const dabs = [...spacer.reset(first)]

  for (let index = 1; index < points.length; index += 1) {
    const point = points[index]

    if (!isNil(point)) {
      dabs.push(...spacer.push(point))
    }
  }

  const last = points.at(-1)

  if (!isNil(last)) {
    dabs.push(last)
  }

  return dabs
}

/**
 * Spacing in image pixels at one brush radius.
 */
export function strokeSpacing(radius: number): number {
  return Math.max(1, brushRadius(radius) / STEP_DIVISOR)
}

/**
 * Paints into the full-resolution mask buffer in place.
 * Dabs are spaced by a quarter of the radius, with the remainder carried across calls.
 */
export function createMaskStrokeSession(params: MaskStrokeSessionParams): MaskStrokeSession {
  assertMaskSize(params)

  const { mask, width, height, isErase } = params
  const radius = brushRadius(params.radius)
  const stamp = getMaskStamp({ radius, hardness: params.hardness })
  const recorder = createMaskRecorder({ mask, width, height })
  const spacer = createStrokeSpacer(strokeSpacing(radius))
  let last: MaskPoint | null = null

  function paintDab(point: MaskPoint): MaskRect | null {
    const left = Math.round(point.x - stamp.radius)
    const top = Math.round(point.y - stamp.radius)

    const rect = clipMaskRect(
      { x: left, y: top, width: stamp.side, height: stamp.side },
      { width, height },
    )

    if (isNil(rect)) {
      return null
    }

    recorder.capture(rect)
    applyMaskStamp({ mask, width, height, stamp, x: point.x, y: point.y, isErase })

    return rect
  }

  function paintAll(points: readonly MaskPoint[]): MaskRect | null {
    let dirty: MaskRect | null = null

    for (const point of points) {
      dirty = unionInto(dirty, paintDab(point))
    }

    return dirty
  }

  function dab(point: MaskPoint): MaskRect | null {
    last = point

    return paintAll(spacer.reset(point))
  }

  return {
    dab,
    extend(point) {
      if (isNil(last)) {
        return dab(point)
      }

      const dirty = paintAll(spacer.push(point))

      last = point

      return dirty
    },
    finish() {
      if (!isNil(last)) {
        paintDab(last)
      }

      last = null

      return recorder.delta()
    },
  }
}

/**
 * Convenience path for tests and one-shot strokes.
 * Returns a painted copy and leaves the input untouched.
 */
export function strokeMask(params: MaskStrokeParams): Uint8Array {
  const output = new Uint8Array(params.mask)

  const session = createMaskStrokeSession({
    mask: output,
    width: params.width,
    height: params.height,
    radius: params.radius,
    hardness: params.hardness,
    isErase: params.isErase,
  })

  const points = params.points

  if (!isEmpty(points)) {
    const first = points[0]

    if (!isNil(first)) {
      session.dab(first)
    }

    for (let index = 1; index < points.length; index += 1) {
      const point = points[index]

      if (!isNil(point)) {
        session.extend(point)
      }
    }

    session.finish()
  }

  return output
}
