import { type PointerEvent, type RefObject, useRef } from 'react'

import type { MaskPoint, MaskStrokeSession } from '@/core/tools/mask/mask-stroke'
import type { MaskDelta } from '@/core/tools/mask/undo-stack'
import type { ToolBox, ToolPoint } from '@/core/tools/tool-inputs'

import type { MaskEditTool } from './mask-editor-types'
import { beginPointer, endPointer, movePointer, type PointerContext } from './mask-pointer-events'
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
  onStroke: (delta: MaskDelta) => void
  onSegmentPoint: (point: ToolPoint) => void
  onSegmentBox: (box: ToolBox) => void
}

export interface MaskPointerHandlers {
  onPointerDown: (event: PointerEvent<HTMLCanvasElement>) => void
  onPointerMove: (event: PointerEvent<HTMLCanvasElement>) => void
  onPointerUp: (event: PointerEvent<HTMLCanvasElement>) => void
}

export function useMaskPointer(params: UseMaskPointerParams): MaskPointerHandlers {
  const { canvasRef, rendererRef, mask, width, height, radius, hardness, tool } = params
  const { onStroke, onSegmentPoint, onSegmentBox } = params
  const sessionRef = useRef<MaskStrokeSession | null>(null)
  const isDrawingRef = useRef(false)
  const segmentStartRef = useRef<MaskPoint | null>(null)
  const segmentLastRef = useRef<MaskPoint | null>(null)

  const context: PointerContext = {
    canvasRef,
    rendererRef,
    mask,
    width,
    height,
    radius,
    hardness,
    isErase: tool === 'erase',
    isSegment: tool === 'segment',
    sessionRef,
    isDrawingRef,
    segmentStartRef,
    segmentLastRef,
    onStroke,
    onSegmentPoint,
    onSegmentBox,
  }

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
