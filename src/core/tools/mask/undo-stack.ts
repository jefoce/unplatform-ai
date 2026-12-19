import { isEmpty, isNil } from 'lodash-es'

import { MASK_UNDO_STEPS } from '../../constants'
import type { MaskBuffer } from './mask-ops'
import {
  blitMaskRect,
  clipMaskRect,
  copyMaskRect,
  isSameMaskRect,
  type MaskRect,
  unionMaskRects,
  writeMaskRect,
} from './mask-region'

export interface MaskDelta {
  rect: MaskRect
  before: Uint8Array
}

export interface MaskUndoStack {
  push(delta: MaskDelta): void
  undo(mask: Uint8Array, width: number): boolean
  redo(mask: Uint8Array, width: number): boolean
  canUndo(): boolean
  canRedo(): boolean
  depth(): number
}

export interface MaskRecorder {
  capture(rect: MaskRect): void
  delta(): MaskDelta | null
}

/**
 * Bounded region history. Every step stores only the bytes under its rect.
 */
export function createMaskUndoStack(): MaskUndoStack {
  const past: MaskDelta[] = []
  let future: MaskDelta[] = []

  function rememberPast(delta: MaskDelta): void {
    past.push(delta)

    if (past.length > MASK_UNDO_STEPS) {
      past.shift()
    }
  }

  return {
    push(delta) {
      rememberPast(delta)
      future = []
    },
    undo(mask, width) {
      const step = past.pop()

      if (isNil(step)) {
        return false
      }

      future.push({
        rect: step.rect,
        before: copyMaskRect({ source: mask, sourceWidth: width, rect: step.rect }),
      })

      writeMaskRect({ target: mask, targetWidth: width, rect: step.rect, data: step.before })

      return true
    },
    redo(mask, width) {
      const step = future.pop()

      if (isNil(step)) {
        return false
      }

      rememberPast({
        rect: step.rect,
        before: copyMaskRect({ source: mask, sourceWidth: width, rect: step.rect }),
      })

      writeMaskRect({ target: mask, targetWidth: width, rect: step.rect, data: step.before })

      return true
    },
    canUndo() {
      return !isEmpty(past)
    },
    canRedo() {
      return !isEmpty(future)
    },
    depth() {
      return past.length
    },
  }
}

/**
 * Records the pre-stroke bytes of every rect a stroke touches.
 * Capture must run before the dab paints into the mask.
 */
export function createMaskRecorder(params: MaskBuffer): MaskRecorder {
  const { mask, width, height } = params
  let bounds: MaskRect | null = null
  let before: Uint8Array | null = null

  function expand(next: MaskRect): void {
    const clipped = clipMaskRect(next, { width, height })

    if (isNil(clipped)) {
      return
    }

    if (isNil(bounds) || isNil(before)) {
      bounds = clipped
      before = copyMaskRect({ source: mask, sourceWidth: width, rect: clipped })

      return
    }

    const union = unionMaskRects(bounds, clipped)

    if (isSameMaskRect(union, bounds)) {
      return
    }

    const nextBefore = copyMaskRect({ source: mask, sourceWidth: width, rect: union })

    blitMaskRect({
      source: before,
      sourceRect: bounds,
      target: nextBefore,
      targetWidth: union.width,
      targetRect: {
        x: bounds.x - union.x,
        y: bounds.y - union.y,
        width: bounds.width,
        height: bounds.height,
      },
    })

    bounds = union
    before = nextBefore
  }

  return {
    capture(rect) {
      expand(rect)
    },
    delta() {
      if (isNil(bounds) || isNil(before)) {
        return null
      }

      return { rect: bounds, before }
    },
  }
}

interface DiffParams extends MaskBuffer {
  before: Uint8Array
}

/**
 * Rect that covers every changed pixel, or null when the buffers match.
 */
export function diffMaskDelta(params: DiffParams): MaskDelta | null {
  const { before, mask, width, height } = params
  let minX = width
  let minY = height
  let maxX = -1
  let maxY = -1

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = y * width + x

      if (before[index] === mask[index]) {
        continue
      }

      minX = Math.min(minX, x)
      maxX = Math.max(maxX, x)
      minY = Math.min(minY, y)
      maxY = Math.max(maxY, y)
    }
  }

  if (maxX < 0 || maxY < 0) {
    return null
  }

  const rect: MaskRect = { x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1 }

  return { rect, before: copyMaskRect({ source: before, sourceWidth: width, rect }) }
}
