import { isNil, minBy } from 'lodash-es'

import { clipEndFrame, timelineTimeAt } from './timeline-math'
import type { EditorClip, EditorProject } from './types'

interface SnapTargetsParams {
  project: EditorProject
  exceptIds: readonly string[]
  playheadFrame: number
}

/** Timeline frames of the beats inside a clip. */
export function beatFrames(clip: EditorClip, fps: number): number[] {
  return clip.beats
    .map((sourceSec) => {
      return Math.round(timelineTimeAt({ clip, fps, sourceSec }) * fps)
    })
    .filter((frame) => {
      return frame >= clip.startFrame && frame < clipEndFrame(clip)
    })
}

/** Frames a dragged edge sticks to: the start, the playhead, other clip edges and beats. */
export function snapTargets(params: SnapTargetsParams): number[] {
  const { project, exceptIds, playheadFrame } = params

  const edges = project.clips
    .filter((clip) => {
      return !exceptIds.includes(clip.id)
    })
    .flatMap((clip) => {
      return [clip.startFrame, clipEndFrame(clip), ...beatFrames(clip, project.fps)]
    })

  return [0, playheadFrame, ...edges]
}

/** `offset` is the number of frames to add to the dragged value. */
export interface SnapResult {
  offset: number

  /** Frame of the guide line, null without a snap. */
  guide: number | null
}

interface SnapParams {
  edges: readonly number[]
  targets: readonly number[]
  tolerance: number
}

/** Smallest move that puts one of the edges on a target. */
export function snapEdges(params: SnapParams): SnapResult {
  const { edges, targets, tolerance } = params

  const hits = edges.flatMap((edge) => {
    return targets.map((guide) => {
      return { offset: guide - edge, guide }
    })
  })

  const best = minBy(hits, (hit) => {
    return Math.abs(hit.offset)
  })

  if (isNil(best) || Math.abs(best.offset) > tolerance) {
    return { offset: 0, guide: null }
  }

  return best
}
