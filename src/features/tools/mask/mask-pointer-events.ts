import { isNil } from 'lodash-es'
import type { PointerEvent } from 'react'

import type { MaskPoint } from '@/core/tools/mask/mask-stroke'
import { toastError } from '@/lib/notify'

import { createLiveStroke, type LiveStrokeSession } from './mask-display-stroke'
import { rasterizeMaskStroke } from './mask-op-worker'
import type { PointerContext } from './mask-pointer-context'
import { segmentBoxPreview, segmentPrompt } from './mask-segment-preview'
import { beginShape, endShape, moveShape } from './mask-shape-pointer'
import { pointerPixel } from './mask-stage-box'

const PAINT_MEASURE = 'mask-paint'

interface PointLike {
  clientX: number
  clientY: number
}

interface PointOfParams {
  event: PointLike
  canvas: HTMLCanvasElement
  width: number
  height: number
}

/**
 * Image pixel under a client point, one mapping for brush, shapes and segment.
 */
function pointOf(params: PointOfParams): MaskPoint | null {
  const { event, canvas, width, height } = params

  return pointerPixel({
    box: canvas.getBoundingClientRect(),
    imageWidth: width,
    imageHeight: height,
    clientX: event.clientX,
    clientY: event.clientY,
  })
}

function recordPaint(started: number): void {
  if (typeof requestAnimationFrame === 'undefined') {
    return
  }

  requestAnimationFrame(() => {
    performance.measure(PAINT_MEASURE, { start: started, end: performance.now() })
  })
}

function openLiveStroke(context: PointerContext): LiveStrokeSession | null {
  const renderer = context.rendererRef.current
  const mask = context.mask

  if (isNil(renderer) || isNil(mask)) {
    return null
  }

  return createLiveStroke({
    renderer,
    mask,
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
  const point = pointOf({ event, canvas, width: context.width, height: context.height })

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

  if (!isNil(context.shape)) {
    beginShape({ context, event, point })

    return
  }

  if (isNil(context.mask)) {
    return
  }

  const live = openLiveStroke(context)

  if (isNil(live)) {
    return
  }

  const started = performance.now()

  live.dab(point)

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

  const point = pointOf({
    event: sample,
    canvas,
    width: context.width,
    height: context.height,
  })

  if (isNil(point)) {
    return
  }

  const started = performance.now()

  live.extend(point)

  recordPaint(started)
}

export function movePointer(context: PointerContext, event: PointerEvent<HTMLCanvasElement>): void {
  if (!isNil(context.shape)) {
    const start = context.shapeStartRef.current

    const last = pointOf({
      event,
      canvas: event.currentTarget,
      width: context.width,
      height: context.height,
    })

    if (!isNil(start) && !isNil(last)) {
      moveShape({ context, event, start, last })
    }

    return
  }

  if (context.isSegment) {
    const start = context.segmentStartRef.current

    if (!isNil(start)) {
      const last = pointOf({
        event,
        canvas: event.currentTarget,
        width: context.width,
        height: context.height,
      })

      context.segmentLastRef.current = last

      if (!isNil(last)) {
        context.onBoxPreview(segmentBoxPreview({ start, last }))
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

  if (!isNil(context.shape)) {
    endShape({
      context,
      event,
      start: context.shapeStartRef.current,
      last: pointOf({
        event,
        canvas,
        width: context.width,
        height: context.height,
      }),
    })

    return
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
