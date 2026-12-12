import { type PointerEvent, type RefObject, useEffect, useRef } from 'react'
import { isNil } from 'lodash-es'

import type { MaskPoint } from '@/core/tools/mask/mask-stroke'
import type { ToolBox, ToolPoint } from '@/core/tools/tool-inputs'

import type { LiveStrokeSession } from './mask-display-stroke'
import type { MaskEditTool } from './mask-editor-types'
import type { PointerContext } from './mask-pointer-context'
import { beginPointer, endPointer, movePointer, moveRawPointer } from './mask-pointer-events'
import type { Renderer } from './mask-renderer'
import type { MaskShapeKind, MaskShapePreview } from './mask-shape'

interface UseMaskPointerParams {
  canvasRef: RefObject<HTMLCanvasElement | null>
  rendererRef: RefObject<Renderer | null>
  mask: Uint8Array | null
  width: number
  height: number
  radius: number
  hardness: number
  zoomScale: number
  tint: readonly [number, number, number, number]
  tool: MaskEditTool
  isSegmentAllowed: boolean
  isPanMode: boolean
  onStrokeMask: (mask: Uint8Array) => void
  onShapePreview: (preview: MaskShapePreview | null) => void
  onSegmentPoint: (point: ToolPoint) => void
  onSegmentBox: (box: ToolBox) => void
  onBoxPreview: (box: ToolBox | null) => void
}

export interface MaskPointerHandlers {
  onPointerDown: (event: PointerEvent<HTMLCanvasElement>) => void
  onPointerMove: (event: PointerEvent<HTMLCanvasElement>) => void
  onPointerUp: (event: PointerEvent<HTMLCanvasElement>) => void
}

function shapeToolOf(tool: MaskEditTool): MaskShapeKind | null {
  if (tool === 'circle' || tool === 'rectangle') {
    return tool
  }

  return null
}

export function useMaskPointer(params: UseMaskPointerParams): MaskPointerHandlers {
  const { canvasRef, rendererRef, mask, width, height } = params
  const { radius, hardness, zoomScale, tint, tool, isSegmentAllowed, isPanMode } = params
  const { onStrokeMask, onShapePreview, onSegmentPoint, onSegmentBox, onBoxPreview } = params
  const liveRefState = useRef<LiveStrokeSession | null>(null)
  const isDrawingRef = useRef(false)
  const rawRef = useRef(false)
  const segmentStartRef = useRef<MaskPoint | null>(null)
  const segmentLastRef = useRef<MaskPoint | null>(null)
  const shapeStartRef = useRef<MaskPoint | null>(null)

  const shape = shapeToolOf(tool)

  const context: PointerContext = {
    canvasRef,
    rendererRef,
    mask,
    width,
    height,
    radius,
    hardness,
    zoomScale,
    tint,
    isErase: tool === 'erase',
    isSegment: tool === 'segment' && isSegmentAllowed,
    shape,
    isPanMode,
    liveRefState,
    isDrawingRef,
    rawRef,
    segmentStartRef,
    segmentLastRef,
    shapeStartRef,
    onStrokeMask,
    onShapePreview,
    onSegmentPoint,
    onSegmentBox,
    onBoxPreview,
  }

  const contextRef = useRef(context)

  useEffect(() => {
    contextRef.current = context
  })

  useEffect(() => {
    const canvas = canvasRef.current

    if (isNil(canvas)) {
      return
    }

    const isRawSupported = 'onpointerrawupdate' in canvas

    rawRef.current = isRawSupported

    if (!isRawSupported) {
      return
    }

    const handleRaw: EventListener = (event) => {
      moveRawPointer(contextRef.current, event as globalThis.PointerEvent)
    }

    canvas.addEventListener('pointerrawupdate', handleRaw)

    return () => {
      canvas.removeEventListener('pointerrawupdate', handleRaw)
    }
  }, [canvasRef, rendererRef])

  const handlePointerDown = (event: PointerEvent<HTMLCanvasElement>) => {
    beginPointer(context, event)
  }

  const handlePointerMove = (event: PointerEvent<HTMLCanvasElement>) => {
    movePointer(context, event)
  }

  const handlePointerUp = (event: PointerEvent<HTMLCanvasElement>) => {
    endPointer(context, event)
  }

  return {
    onPointerDown: handlePointerDown,
    onPointerMove: handlePointerMove,
    onPointerUp: handlePointerUp,
  }
}
