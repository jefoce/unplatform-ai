import { isNil } from 'lodash-es'

import { MASK_SEGMENT_DRAG_PX } from '@/core/constants'
import type { MaskPoint } from '@/core/tools/mask/mask-stroke'
import type { ToolBox, ToolPoint, ToolPointLabel } from '@/core/tools/tool-inputs'

interface ImagePointParams {
  point: MaskPoint
  canvas: HTMLCanvasElement
  width: number
  height: number
}

export interface SegmentBoxParams {
  start: MaskPoint
  last: MaskPoint
  canvas: HTMLCanvasElement
  width: number
  height: number
}

interface SegmentPromptParams extends SegmentBoxParams {
  isAlt: boolean
  onSegmentPoint: (point: ToolPoint) => void
  onSegmentBox: (box: ToolBox) => void
}

export function imagePoint(params: ImagePointParams): MaskPoint {
  const { point, canvas, width, height } = params

  return {
    x: (point.x * width) / Math.max(1, canvas.width),
    y: (point.y * height) / Math.max(1, canvas.height),
  }
}

function dragBox(params: SegmentBoxParams): ToolBox | null {
  const { start, last, canvas, width, height } = params
  const from = imagePoint({ point: start, canvas, width, height })
  const to = imagePoint({ point: last, canvas, width, height })

  const isDrag =
    Math.abs(from.x - to.x) >= MASK_SEGMENT_DRAG_PX ||
    Math.abs(from.y - to.y) >= MASK_SEGMENT_DRAG_PX

  if (!isDrag) {
    return null
  }

  return {
    x1: Math.min(from.x, to.x),
    y1: Math.min(from.y, to.y),
    x2: Math.max(from.x, to.x),
    y2: Math.max(from.y, to.y),
  }
}

/**
 * Box feedback while a segment drag is in progress, null below the drag threshold.
 */
export function segmentBoxPreview(params: SegmentBoxParams): ToolBox | null {
  return dragBox(params)
}

/**
 * Sends a segment box on a drag, or a point on a click.
 */
export function segmentPrompt(params: SegmentPromptParams): void {
  const { start, canvas, width, height, isAlt, onSegmentPoint, onSegmentBox } = params
  const box = dragBox(params)

  if (!isNil(box)) {
    onSegmentBox(box)

    return
  }

  const from = imagePoint({ point: start, canvas, width, height })
  const label: ToolPointLabel = isAlt ? 0 : 1

  onSegmentPoint({ x: from.x, y: from.y, label })
}
