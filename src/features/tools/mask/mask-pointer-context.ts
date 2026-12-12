import type { RefObject } from 'react'

import type { MaskPoint } from '@/core/tools/mask/mask-stroke'
import type { ToolBox, ToolPoint } from '@/core/tools/tool-inputs'

import type { LiveStrokeSession } from './mask-display-stroke'
import type { Renderer } from './mask-renderer'
import type { MaskShapeKind, MaskShapePreview } from './mask-shape'

export interface PointerContext {
  canvasRef: RefObject<HTMLCanvasElement | null>
  rendererRef: RefObject<Renderer | null>
  mask: Uint8Array | null
  width: number
  height: number
  radius: number
  hardness: number
  zoomScale: number
  tint: readonly [number, number, number, number]
  isErase: boolean
  isSegment: boolean
  shape: MaskShapeKind | null
  isPanMode: boolean
  liveRefState: RefObject<LiveStrokeSession | null>
  isDrawingRef: RefObject<boolean>
  rawRef: RefObject<boolean>
  segmentStartRef: RefObject<MaskPoint | null>
  segmentLastRef: RefObject<MaskPoint | null>
  shapeStartRef: RefObject<MaskPoint | null>
  onStrokeMask: (mask: Uint8Array) => void
  onShapePreview: (preview: MaskShapePreview | null) => void
  onSegmentPoint: (point: ToolPoint) => void
  onSegmentBox: (box: ToolBox) => void
  onBoxPreview: (box: ToolBox | null) => void
}
