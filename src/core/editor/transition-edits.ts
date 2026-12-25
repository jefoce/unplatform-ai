import { isNil } from 'lodash-es'

import { replaceClip, shiftTrack } from './edits'
import { shiftPoints } from './motion'
import {
  clipEndFrame,
  findClip,
  nextOverlap,
  previousClip,
  sourceHandles,
  transitionFrames,
} from './timeline-math'
import type { TransitionId } from './transitions'
import type { EditorClip, EditorProject } from './types'

export const DEFAULT_TRANSITION_SEC = 0.5

/** Clip before this one, when the two touch or already overlap. */
export function touchingPrevious(project: EditorProject, clipId: string | null): EditorClip | null {
  const clip = findClip(project, clipId)

  if (isNil(clip)) {
    return null
  }

  const previous = previousClip(project, clip)

  if (isNil(previous) || clipEndFrame(previous) < clip.startFrame) {
    return null
  }

  return previous
}

/** Turns the overlap back into a hard cut at the later clip's own start. */
export function removeTransition(project: EditorProject, clipId: string): EditorProject {
  const clip = findClip(project, clipId)

  if (isNil(clip)) {
    return project
  }

  const overlap = transitionFrames(project, clip)

  return replaceClip(project, {
    ...clip,
    startFrame: clip.startFrame + overlap,
    durationFrames: Math.max(1, clip.durationFrames - overlap),
    sourceInSec: clip.sourceInSec + (overlap / project.fps) * clip.speed,
    ...shiftPoints(clip, { frames: -overlap }),
  })
}

interface ClipPair {
  previous: EditorClip
  clip: EditorClip
}

/** Half of the shorter clip at most, and never into the transition on its other side. */
function longestTransition(project: EditorProject, pair: ClipPair): number {
  const { previous, clip } = pair

  return Math.min(
    Math.floor(Math.min(previous.durationFrames, clip.durationFrames) / 2),
    previous.durationFrames - transitionFrames(project, previous) - 1,
    clip.durationFrames - nextOverlap(project, clip) - 1,
  )
}

interface SetTransitionParams {
  project: EditorProject
  clipId: string
  kind: TransitionId
  frames: number
}

/**
 * Overlaps a clip with the one before it. Unused source fills the overlap first,
 * so the timeline keeps its length. Only when there is none do later clips move left.
 */
export function setTransition(params: SetTransitionParams): EditorProject {
  const { clipId, kind } = params
  const project = removeTransition(params.project, clipId)
  const clip = findClip(project, clipId)
  const previous = touchingPrevious(project, clipId)

  if (isNil(clip) || isNil(previous)) {
    return params.project
  }

  const longest = longestTransition(project, { previous, clip })

  if (longest < 1) {
    return params.project
  }

  const frames = Math.min(Math.max(1, Math.round(params.frames)), longest)
  const head = Math.min(frames, sourceHandles(clip, project.fps).inFrames)
  const tail = Math.min(frames - head, sourceHandles(previous, project.fps).outFrames)
  const missing = frames - head - tail

  const longer = replaceClip(project, {
    ...previous,
    durationFrames: previous.durationFrames + tail,
  })

  const early = replaceClip(longer, {
    ...clip,
    transition: kind,
    startFrame: clip.startFrame - head,
    durationFrames: clip.durationFrames + head,
    sourceInSec: Math.max(0, clip.sourceInSec - (head / project.fps) * clip.speed),
    ...shiftPoints(clip, { frames: head }),
  })

  return shiftTrack(early, {
    trackId: clip.trackId,
    fromFrame: clip.startFrame - head,
    frames: -missing,
  })
}
