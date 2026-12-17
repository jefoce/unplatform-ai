import { isNil } from 'lodash-es'

import { MASK_SEGMENT_DRAG_PX } from '@/core/constants'
import type { MaskPoint } from '@/core/tools/mask/mask-stroke'
import type { ToolBox, ToolPoint, ToolPointLabel } from '@/core/tools/tool-inputs'

export interface SegmentBoxParams {
  start: MaskPoint
  last: MaskPoint
}

interface SegmentPromptParams extends SegmentBoxParams {
  isAlt: boolean
  onSegmentPoint: (point: ToolPoint) => void
  onSegmentBox: (box: ToolBox) => void
}

function dragBox(params: SegmentBoxParams): ToolBox | null {
  const { start, last } = params

  const isDrag =
    Math.abs(start.x - last.x) >= MASK_SEGMENT_DRAG_PX ||
    Math.abs(start.y - last.y) >= MASK_SEGMENT_DRAG_PX

  if (!isDrag) {
    return null
  }

  return {
    x1: Math.min(start.x, last.x),
    y1: Math.min(start.y, last.y),
    x2: Math.max(start.x, last.x),
    y2: Math.max(start.y, last.y),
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
  const { start, isAlt, onSegmentPoint, onSegmentBox } = params
  const box = dragBox(params)

  if (!isNil(box)) {
    onSegmentBox(box)

    return
  }

  const label: ToolPointLabel = isAlt ? 0 : 1

  onSegmentPoint({ x: start.x, y: start.y, label })
}
