import { isNil } from 'lodash-es'
import type { PointerEvent, RefObject } from 'react'

import type { MaskPoint } from '@/core/tools/mask/mask-stroke'
import type { ToolBox, ToolPoint } from '@/core/tools/tool-inputs'
import { toastError } from '@/lib/notify'

import { createLiveStroke, type LiveStrokeSession } from './mask-display-stroke'
import { rasterizeMaskStroke } from './mask-op-worker'
import { imagePoint, segmentBoxPreview, segmentPrompt } from './mask-segment-preview'

const PAINT_MEASURE = 'mask-paint'

interface PointLike {
  clientX: number
  clientY: number
}

interface PointOfParams {
  event: PointLike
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

function recordPaint(started: number): void {
  if (typeof requestAnimationFrame === 'undefined') {
    return
  }

  requestAnimationFrame(() => {
    performance.measure(PAINT_MEASURE, { start: started, end: performance.now() })
  })
}

export interface PointerContext {
  canvasRef: RefObject<HTMLCanvasElement | null>
  liveRef: RefObject<HTMLCanvasElement | null>
  mask: Uint8Array | null
  width: number
  height: number
  radius: number
  hardness: number
  zoomScale: number
  isErase: boolean
  isSegment: boolean
  isPanMode: boolean
  liveRefState: RefObject<LiveStrokeSession | null>
  isDrawingRef: RefObject<boolean>
  rawRef: RefObject<boolean>
  segmentStartRef: RefObject<MaskPoint | null>
  segmentLastRef: RefObject<MaskPoint | null>
  onStrokeMask: (mask: Uint8Array) => void
  onSegmentPoint: (point: ToolPoint) => void
  onSegmentBox: (box: ToolBox) => void
  onBoxPreview: (box: ToolBox | null) => void
}

function openLiveStroke(context: PointerContext): LiveStrokeSession | null {
  const canvas = context.liveRef.current

  if (isNil(canvas)) {
    return null
  }

  return createLiveStroke({
    canvas,
    width: context.width,
    height: context.height,
    radius: context.radius,
    hardness: context.hardness,
    isErase: context.isErase,
    zoomScale: context.zoomScale,
  })
}

export function beginPointer(
  context: PointerContext,
  event: PointerEvent<HTMLCanvasElement>,
): void {
  const canvas = event.currentTarget
  const point = pointOf({ event, canvas })

  if (event.button !== 0 || isNil(point) || context.isPanMode) {
    return
  }

  if (context.isSegment) {
    canvas.setPointerCapture(event.pointerId)
    context.segmentStartRef.current = point
    context.segmentLastRef.current = point
    context.onBoxPreview(null)

    return
  }

  if (isNil(context.mask)) {
    return
  }

  // Convert before the live canvas resizes, or the ratio changes under the point.
  const imagePosition = imagePoint({ point, canvas, width: context.width, height: context.height })
  const live = openLiveStroke(context)

  if (isNil(live)) {
    return
  }

  const started = performance.now()

  live.dab(imagePosition)

  canvas.setPointerCapture(event.pointerId)
  context.liveRefState.current = live
  context.isDrawingRef.current = true

  recordPaint(started)
}

/**
 * Paints one already-coalesced pointer sample on the live canvas.
 * Raw events call this per coalesced sample, pointermove once per event.
 */
function extendPointer(context: PointerContext, sample: PointLike): void {
  const canvas = context.canvasRef.current

  if (isNil(canvas) || !context.isDrawingRef.current) {
    return
  }

  const live = context.liveRefState.current

  if (isNil(live)) {
    return
  }

  const point = pointOf({ event: sample, canvas })

  if (isNil(point)) {
    return
  }

  const started = performance.now()

  live.extend(imagePoint({ point, canvas, width: context.width, height: context.height }))

  recordPaint(started)
}

export function movePointer(context: PointerContext, event: PointerEvent<HTMLCanvasElement>): void {
  if (context.isSegment) {
    const start = context.segmentStartRef.current

    if (!isNil(start)) {
      const last = pointOf({ event, canvas: event.currentTarget })

      context.segmentLastRef.current = last

      if (!isNil(last)) {
        context.onBoxPreview(
          segmentBoxPreview({
            start,
            last,
            canvas: event.currentTarget,
            width: context.width,
            height: context.height,
          }),
        )
      }
    }

    return
  }

  extendPointer(context, event.nativeEvent)
}

export function moveRawPointer(context: PointerContext, event: globalThis.PointerEvent): void {
  if (!context.isDrawingRef.current) {
    return
  }

  const samples = event.getCoalescedEvents()

  if (samples.length === 0) {
    extendPointer(context, event)

    return
  }

  for (const sample of samples) {
    extendPointer(context, sample)
  }
}

function commitStroke(context: PointerContext, live: LiveStrokeSession): void {
  const points = live.finish()
  const mask = context.mask

  if (isNil(mask) || points.length === 0) {
    live.clear()

    return
  }

  void rasterizeMaskStroke({
    mask,
    width: context.width,
    height: context.height,
    points,
    radius: context.radius,
    hardness: context.hardness,
    isErase: context.isErase,
  })
    .then((next) => {
      context.onStrokeMask(next)
      live.clear()
    })
    .catch((error: unknown) => {
      live.clear()
      toastError(error)
    })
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
    context.onBoxPreview(null)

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

  const live = context.liveRefState.current

  context.isDrawingRef.current = false
  context.liveRefState.current = null

  if (!isNil(live)) {
    commitStroke(context, live)
  }
}
