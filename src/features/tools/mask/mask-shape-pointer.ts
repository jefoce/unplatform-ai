import { isNil } from 'lodash-es'
import type { PointerEvent } from 'react'

import type { MaskPoint } from '@/core/tools/mask/mask-stroke'

import type { PointerContext } from './mask-pointer-context'
import { rasterizeShape, shapeBox, shapeClickBox } from './mask-shape'

interface ShapeMoveParams {
  context: PointerContext
  event: PointerEvent<HTMLCanvasElement>
  start: MaskPoint
  last: MaskPoint
}

interface ShapeBeginParams {
  context: PointerContext
  event: PointerEvent<HTMLCanvasElement>
  point: MaskPoint
}

export function beginShape(params: ShapeBeginParams): void {
  const { context, event, point } = params

  if (isNil(context.shape) || isNil(context.mask)) {
    return
  }

  event.currentTarget.setPointerCapture(event.pointerId)
  context.shapeStartRef.current = point
  context.onShapePreview(null)
}

export function moveShape(params: ShapeMoveParams): boolean {
  const { context, event, start, last } = params
  const { shape } = context

  if (isNil(shape)) {
    return false
  }

  context.onShapePreview({
    kind: shape,
    box: shapeBox({ start, last, isShift: event.shiftKey, isAlt: event.altKey }),
  })

  return true
}

interface ShapeEndParams {
  context: PointerContext
  event: PointerEvent<HTMLCanvasElement>
  start: MaskPoint | null
  last: MaskPoint | null
}

/**
 * Commits the dragged shape in one step and clears the preview.
 */
export function endShape(params: ShapeEndParams): boolean {
  const { context, event, start, last } = params
  const { shape, mask } = context

  if (isNil(shape)) {
    return false
  }

  context.shapeStartRef.current = null
  context.onShapePreview(null)

  if (isNil(start) || isNil(last) || isNil(mask)) {
    return true
  }

  const dragged = shapeBox({ start, last, isShift: event.shiftKey, isAlt: event.altKey })

  let box = dragged

  if (dragged.width < 1 || dragged.height < 1) {
    box = shapeClickBox({ point: start, radius: context.radius })
  }

  context.onStrokeMask(
    rasterizeShape({
      mask,
      width: context.width,
      height: context.height,
      kind: shape,
      box,
      hardness: context.hardness,
    }),
  )

  return true
}
