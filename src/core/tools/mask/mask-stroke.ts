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

interface InterpolateParams {
  from: MaskPoint
  to: MaskPoint
  ratio: number
}

const STEP_DIVISOR = 2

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
 * Paints into the full-resolution mask buffer in place.
 * Dabs are spaced by half the radius, with the remainder carried across calls.
 */
export function createMaskStrokeSession(params: MaskStrokeSessionParams): MaskStrokeSession {
  assertMaskSize(params)

  const { mask, width, height, isErase } = params
  const radius = brushRadius(params.radius)
  const stamp = getMaskStamp({ radius, hardness: params.hardness })
  const recorder = createMaskRecorder({ mask, width, height })
  const step = Math.max(1, radius / STEP_DIVISOR)
  let last: MaskPoint | null = null
  let carried = 0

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

  function dab(point: MaskPoint): MaskRect | null {
    last = point
    carried = 0

    return paintDab(point)
  }

  return {
    dab,
    extend(point) {
      if (isNil(last)) {
        return dab(point)
      }

      const from = last
      const distance = Math.hypot(point.x - from.x, point.y - from.y)

      if (distance === 0) {
        return null
      }

      let travelled = step - carried
      let dirty: MaskRect | null = null

      while (travelled <= distance) {
        dirty = unionInto(
          dirty,
          paintDab(interpolate({ from, to: point, ratio: travelled / distance })),
        )

        travelled += step
      }

      carried = distance - (travelled - step)
      last = point

      return dirty
    },
    finish() {
      if (!isNil(last)) {
        paintDab(last)
      }

      last = null
      carried = 0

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
