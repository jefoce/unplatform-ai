import { isNil } from 'lodash-es'
import type { PointerEvent, RefObject } from 'react'

import { MASK_SEGMENT_DRAG_PX } from '@/core/constants'
import { hardnessFalloff } from '@/core/tools/mask/mask-ops'
import { type MaskPoint, strokeMask } from '@/core/tools/mask/mask-stroke'
import type { ToolBox, ToolPoint, ToolPointLabel } from '@/core/tools/tool-inputs'

import type { Renderer } from './mask-renderer'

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

interface DisplayRadiusParams {
  radius: number
  width: number
  canvasWidth: number
}

function displayRadius(params: DisplayRadiusParams): number {
  const { radius, width, canvasWidth } = params

  return Math.max(1, (radius / Math.max(1, width)) * canvasWidth)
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

interface FinishBrushParams {
  mask: Uint8Array
  points: MaskPoint[]
  canvas: HTMLCanvasElement
  width: number
  height: number
  radius: number
  hardness: number
  isErase: boolean
  onCommit: (mask: Uint8Array) => void
}

function finishBrush(params: FinishBrushParams): void {
  const { mask, points, canvas, width, height, radius, hardness, isErase, onCommit } = params
  const scaleX = width / Math.max(1, canvas.width)
  const scaleY = height / Math.max(1, canvas.height)

  const mapped = points.map((point) => {
    return { x: point.x * scaleX, y: point.y * scaleY }
  })

  onCommit(
    strokeMask({
      mask,
      width,
      height,
      points: mapped,
      radius,
      hardness,
      isErase,
    }),
  )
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
  pointsRef: RefObject<MaskPoint[]>
  isDrawingRef: RefObject<boolean>
  segmentStartRef: RefObject<MaskPoint | null>
  segmentLastRef: RefObject<MaskPoint | null>
  onCommit: (mask: Uint8Array) => void
  onSegmentPoint: (point: ToolPoint) => void
  onSegmentBox: (box: ToolBox) => void
}

interface PaintSegmentParams {
  context: PointerContext
  from: MaskPoint
  to: MaskPoint
}

function paintSegment(params: PaintSegmentParams): void {
  const { context, from, to } = params
  const canvasWidth = context.canvasRef.current?.width ?? context.width

  context.rendererRef.current?.paint({
    from,
    to,
    radius: displayRadius({
      radius: context.radius,
      width: context.width,
      canvasWidth,
    }),
    falloff: hardnessFalloff(context.hardness),
    isErase: context.isErase,
  })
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

  event.currentTarget.setPointerCapture(event.pointerId)
  context.pointsRef.current = [point]
  context.isDrawingRef.current = true
  paintSegment({ context, from: point, to: point })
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
  const previous = context.pointsRef.current.at(-1)

  if (isNil(point) || isNil(previous)) {
    return
  }

  context.pointsRef.current.push(point)
  paintSegment({ context, from: previous, to: point })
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

  if (!context.isDrawingRef.current || isNil(context.mask)) {
    return
  }

  context.isDrawingRef.current = false

  finishBrush({
    mask: context.mask,
    points: context.pointsRef.current,
    canvas,
    width: context.width,
    height: context.height,
    radius: context.radius,
    hardness: context.hardness,
    isErase: context.isErase,
    onCommit: context.onCommit,
  })

  context.pointsRef.current = []
}
