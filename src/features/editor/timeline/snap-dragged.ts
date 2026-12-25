import { snapEdges, type SnapResult, snapTargets } from '@/core/editor/snapping'
import type { EditorProject } from '@/core/editor/types'

import { useEditorStore } from '../editor-store'
import { playheadSec } from '../playback-store'

/** Distance within which an edge sticks to another one. */
const SNAP_PX = 8

/** Clips that move. They never snap to themselves. */
interface DraggedEdges {
  clipIds: readonly string[]
  edges: number[]
  pixelsPerFrame: number
}

/** Snaps dragged clip edges, unless snapping is off. */
export function snapDragged(project: EditorProject, dragged: DraggedEdges): SnapResult {
  const { clipIds, edges, pixelsPerFrame } = dragged

  if (!useEditorStore.getState().isSnapping) {
    return { offset: 0, guide: null }
  }

  const playheadFrame = Math.round(playheadSec() * project.fps)

  return snapEdges({
    edges,
    targets: snapTargets({ project, exceptIds: clipIds, playheadFrame }),
    tolerance: SNAP_PX / pixelsPerFrame,
  })
}
