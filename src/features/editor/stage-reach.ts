import type { PixelSize } from '@/core/media/geometry'

import { useEditorStore } from './editor-store'

/** Screen pixels within which something sticks to a line. The same as on the timeline. */
const SNAP_PX = 8

export interface StageReach {
  x: number
  y: number
}

/** How near an edge has to be, as shares of a frame on the screen. Null while the magnet is off. */
export function stageReach(screen: PixelSize): StageReach | null {
  if (!useEditorStore.getState().isSnapping) {
    return null
  }

  return { x: SNAP_PX / screen.width, y: SNAP_PX / screen.height }
}
