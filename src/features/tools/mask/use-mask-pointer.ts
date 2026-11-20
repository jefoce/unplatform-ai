import { type PointerEvent, type RefObject, useRef } from 'react'
import { isNil } from 'lodash-es'

import { hardnessFalloff } from '@/core/tools/mask/mask-ops'
import { type MaskPoint, strokeMask } from '@/core/tools/mask/mask-stroke'

import type { MaskEditTool } from './mask-editor-types'
import type { Renderer } from './mask-renderer'

interface UseMaskPointerParams {
  canvasRef: RefObject<HTMLCanvasElement | null>
  rendererRef: RefObject<Renderer | null>
  mask: Uint8Array | null
  width: number
  height: number
  radius: number
  hardness: number
  tool: MaskEditTool
  onCommit: (mask: Uint8Array) => void
}

export interface MaskPointerHandlers {
  onPointerDown: (event: PointerEvent<HTMLCanvasElement>) => void
  onPointerMove: (event: PointerEvent<HTMLCanvasElement>) => void
  onPointerUp: (event: PointerEvent<HTMLCanvasElement>) => void
}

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

export function useMaskPointer(params: UseMaskPointerParams): MaskPointerHandlers {
  const { canvasRef, rendererRef, mask, width, height, radius, hardness, tool, onCommit } = params
  const pointsRef = useRef<MaskPoint[]>([])
  const isDrawingRef = useRef(false)
  const isErase = tool === 'erase'

  const paintSegment = (from: MaskPoint, to: MaskPoint) => {
    const canvasWidth = canvasRef.current?.width ?? width

    rendererRef.current?.paint({
      from,
      to,
      radius: displayRadius({ radius, width, canvasWidth }),
      falloff: hardnessFalloff(hardness),
      isErase,
    })
  }

  const handlePointerDown = (event: PointerEvent<HTMLCanvasElement>) => {
    const point = pointOf({ event, canvas: event.currentTarget })

    if (event.button !== 0 || tool === 'segment' || isNil(mask) || isNil(point)) {
      return
    }

    event.currentTarget.setPointerCapture(event.pointerId)
    pointsRef.current = [point]
    isDrawingRef.current = true
    paintSegment(point, point)
  }

  const handlePointerMove = (event: PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) {
      return
    }

    const point = pointOf({ event, canvas: event.currentTarget })
    const previous = pointsRef.current.at(-1)

    if (isNil(point) || isNil(previous)) {
      return
    }

    pointsRef.current.push(point)
    paintSegment(previous, point)
  }

  const handlePointerUp = (event: PointerEvent<HTMLCanvasElement>) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }

    if (!isDrawingRef.current || isNil(mask)) {
      return
    }

    isDrawingRef.current = false

    const canvas = event.currentTarget
    const scaleX = width / canvas.width
    const scaleY = height / canvas.height

    const points = pointsRef.current.map((point) => {
      return { x: point.x * scaleX, y: point.y * scaleY }
    })

    pointsRef.current = []

    onCommit(
      strokeMask({
        mask,
        width,
        height,
        points,
        radius,
        hardness,
        isErase,
      }),
    )
  }

  return {
    onPointerDown: handlePointerDown,
    onPointerMove: handlePointerMove,
    onPointerUp: handlePointerUp,
  }
}
