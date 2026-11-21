import { isNil } from 'lodash-es'
import type { PointerEvent, RefObject } from 'react'

import { MASK_SEGMENT_DRAG_PX } from '@/core/constants'
import type { MaskRect } from '@/core/tools/mask/mask-region'
import {
  createMaskStrokeSession,
  type MaskPoint,
  type MaskStrokeSession,
} from '@/core/tools/mask/mask-stroke'
import type { MaskDelta } from '@/core/tools/mask/undo-stack'
import type { ToolBox, ToolPoint, ToolPointLabel } from '@/core/tools/tool-inputs'

import type { Renderer } from './mask-renderer'

const PAINT_MEASURE = 'mask-paint'

interface PointOfParams {
  event: PointerEvent<HTMLCanvasElement>
  canvas: HTMLCanvasElement
}

function pointOf(params: PointOfParams): MaskPoint | null {
  const { event, canvas } = params
  const rect = canvas.getBoundingClientRect()

  if (rect.width <= 0 || rect.height <= 0) {
    return null
  }

  return {
    x: ((event.clientX - rect.left) / rect.width) * canvas.width,
    y: ((event.clientY - rect.top) / rect.height) * canvas.height,
  }
}

interface ImagePointParams {
  point: MaskPoint
  canvas: HTMLCanvasElement
  width: number
  height: number
}

function imagePoint(params: ImagePointParams): MaskPoint {
  const { point, canvas, width, height } = params

  return {
    x: (point.x * width) / Math.max(1, canvas.width),
    y: (point.y * height) / Math.max(1, canvas.height),
  }
}

interface SegmentPromptParams {
  start: MaskPoint
  last: MaskPoint
  canvas: HTMLCanvasElement
  width: number
  height: number
  isAlt: boolean
  onSegmentPoint: (point: ToolPoint) => void
  onSegmentBox: (box: ToolBox) => void
}

function segmentPrompt(params: SegmentPromptParams): void {
  const { start, last, canvas, width, height, isAlt, onSegmentPoint, onSegmentBox } = params
  const from = imagePoint({ point: start, canvas, width, height })
  const to = imagePoint({ point: last, canvas, width, height })

  const isDrag =
    Math.abs(from.x - to.x) >= MASK_SEGMENT_DRAG_PX ||
    Math.abs(from.y - to.y) >= MASK_SEGMENT_DRAG_PX

  if (isDrag) {
    onSegmentBox({
      x1: Math.min(from.x, to.x),
      y1: Math.min(from.y, to.y),
      x2: Math.max(from.x, to.x),
      y2: Math.max(from.y, to.y),
    })

    return
  }

  const label: ToolPointLabel = isAlt ? 0 : 1

  onSegmentPoint({ x: from.x, y: from.y, label })
}

function recordPaint(started: number): void {
  if (typeof requestAnimationFrame === 'undefined') {
    return
  }

  requestAnimationFrame(() => {
    performance.measure(PAINT_MEASURE, { start: started, end: performance.now() })
  })
}

function paintRegion(context: PointerContext, rect: MaskRect): void {
  context.rendererRef.current?.paintRegion({ rect })
}

export interface PointerContext {
  canvasRef: RefObject<HTMLCanvasElement | null>
  rendererRef: RefObject<Renderer | null>
  mask: Uint8Array | null
  width: number
  height: number
  radius: number
  hardness: number
  isErase: boolean
  isSegment: boolean
  sessionRef: RefObject<MaskStrokeSession | null>
  isDrawingRef: RefObject<boolean>
  segmentStartRef: RefObject<MaskPoint | null>
  segmentLastRef: RefObject<MaskPoint | null>
  onStroke: (delta: MaskDelta) => void
  onSegmentPoint: (point: ToolPoint) => void
  onSegmentBox: (box: ToolBox) => void
}

export function beginPointer(
  context: PointerContext,
  event: PointerEvent<HTMLCanvasElement>,
): void {
  const point = pointOf({ event, canvas: event.currentTarget })

  if (event.button !== 0 || isNil(point)) {
    return
  }

  if (context.isSegment) {
    event.currentTarget.setPointerCapture(event.pointerId)
    context.segmentStartRef.current = point
    context.segmentLastRef.current = point

    return
  }

  if (isNil(context.mask)) {
    return
  }

  const started = performance.now()

  const session = createMaskStrokeSession({
    mask: context.mask,
    width: context.width,
    height: context.height,
    radius: context.radius,
    hardness: context.hardness,
    isErase: context.isErase,
  })

  const rect = session.dab(point)

  event.currentTarget.setPointerCapture(event.pointerId)
  context.sessionRef.current = session
  context.isDrawingRef.current = true

  if (!isNil(rect)) {
    paintRegion(context, rect)
  }

  recordPaint(started)
}

export function movePointer(context: PointerContext, event: PointerEvent<HTMLCanvasElement>): void {
  if (context.isSegment) {
    if (!isNil(context.segmentStartRef.current)) {
      context.segmentLastRef.current = pointOf({ event, canvas: event.currentTarget })
    }

    return
  }

  if (!context.isDrawingRef.current) {
    return
  }

  const point = pointOf({ event, canvas: event.currentTarget })
  const session = context.sessionRef.current

  if (isNil(point) || isNil(session)) {
    return
  }

  const started = performance.now()
  const rect = session.extend(point)

  if (!isNil(rect)) {
    paintRegion(context, rect)
  }

  recordPaint(started)
}

export function endPointer(context: PointerContext, event: PointerEvent<HTMLCanvasElement>): void {
  const canvas = event.currentTarget

  if (canvas.hasPointerCapture(event.pointerId)) {
    canvas.releasePointerCapture(event.pointerId)
  }

  if (context.isSegment) {
    const start = context.segmentStartRef.current
    const last = context.segmentLastRef.current

    context.segmentStartRef.current = null
    context.segmentLastRef.current = null

    if (!isNil(start) && !isNil(last)) {
      segmentPrompt({
        start,
        last,
        canvas,
        width: context.width,
        height: context.height,
        isAlt: event.altKey,
        onSegmentPoint: context.onSegmentPoint,
        onSegmentBox: context.onSegmentBox,
      })
    }

    return
  }

  const session = context.sessionRef.current

  if (!context.isDrawingRef.current || isNil(session)) {
    return
  }

  const started = performance.now()
  const delta = session.finish()

  context.isDrawingRef.current = false
  context.sessionRef.current = null

  if (!isNil(delta)) {
    paintRegion(context, delta.rect)
    context.onStroke(delta)
  }

  recordPaint(started)
}
