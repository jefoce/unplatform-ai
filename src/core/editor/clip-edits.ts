import { isEmpty, isNil } from 'lodash-es'

import { addClip, fitInside, isProjectFull, replaceClip, shiftTrack } from './edits'
import { lineGainAt } from './gain'
import { shiftPoints } from './motion'
import {
  clipEndFrame,
  findClip,
  nextOverlap,
  sourceHandles,
  transitionFrames,
} from './timeline-math'
import {
  type EditorClip,
  type EditorProject,
  MAX_SPEED,
  MIN_SPEED,
  type VolumePoint,
} from './types'

interface SplitClipParams {
  project: EditorProject
  clipId: string
  frame: number
  newId: string
}

interface CutPlace {
  clip: EditorClip
  frame: number
}

/** Not inside a transition: there two clips play at once, and a cut has no clear side. */
export function canSplit(project: EditorProject, at: CutPlace): boolean {
  const { clip, frame } = at
  const from = clip.startFrame + transitionFrames(project, clip)
  const to = clipEndFrame(clip) - nextOverlap(project, clip)

  return frame > from && frame < to
}

/** Cuts a clip in two. The volume line keeps its shape on both sides. */
export function splitClip(params: SplitClipParams): EditorProject {
  const { project, clipId, frame, newId } = params
  const clip = findClip(project, clipId)

  if (isNil(clip) || isProjectFull(project) || !canSplit(project, { clip, frame })) {
    return project
  }

  const offset = frame - clip.startFrame
  const cutPoint: VolumePoint[] = []

  if (!isEmpty(clip.volumePoints)) {
    cutPoint.push({ frame: offset, gain: lineGainAt(clip.volumePoints, offset) })
  }

  const before = clip.volumePoints.filter((point) => {
    return point.frame < offset
  })

  const after = clip.volumePoints.filter((point) => {
    return point.frame > offset
  })

  const left: EditorClip = {
    ...clip,
    durationFrames: offset,
    fadeOutFrames: 0,
    volumePoints: [...before, ...cutPoint],
  }

  const right: EditorClip = {
    ...clip,
    id: newId,
    startFrame: frame,
    durationFrames: clip.durationFrames - offset,
    sourceInSec: clip.sourceInSec + (offset / project.fps) * clip.speed,
    fadeInFrames: 0,
    ...shiftPoints({ ...clip, volumePoints: [...cutPoint, ...after] }, { frames: -offset }),
  }

  const next = replaceClip(project, left)

  return { ...next, clips: [...next.clips, fitInside(right)] }
}

interface DuplicateOptions {
  clipId: string
  newId: string
}

export function duplicateClip(project: EditorProject, options: DuplicateOptions): EditorProject {
  const clip = findClip(project, options.clipId)

  if (isNil(clip)) {
    return project
  }

  return addClip(project, { ...clip, id: options.newId, startFrame: clipEndFrame(clip) })
}

interface SpeedOptions {
  clipId: string
  speed: number
}

/** Changes the speed, keeps the used source and moves later clips along. */
export function setClipSpeed(project: EditorProject, options: SpeedOptions): EditorProject {
  const clip = findClip(project, options.clipId)

  if (isNil(clip)) {
    return project
  }

  // Both transitions need their frames, so a clip can only get so short.
  const shortest = transitionFrames(project, clip) + nextOverlap(project, clip) + 1
  const fastest = Math.min(MAX_SPEED, (clip.speed * clip.durationFrames) / shortest)
  const speed = Math.max(Math.min(options.speed, fastest), MIN_SPEED)
  const ratio = clip.speed / speed
  const wanted = Math.max(shortest, Math.round(clip.durationFrames * ratio))
  const { outFrames } = sourceHandles({ ...clip, speed, durationFrames: wanted }, project.fps)
  // Rounding up may ask for a frame that the source does not have.
  const isPastEnd = outFrames === 0 && wanted > clip.durationFrames * ratio
  const durationFrames = isPastEnd ? wanted - 1 : wanted

  const next = replaceClip(project, {
    ...clip,
    speed,
    durationFrames,
    ...shiftPoints(clip, { frames: 0, ratio }),
  })

  return shiftTrack(next, {
    trackId: clip.trackId,
    fromFrame: clip.startFrame + 1,
    frames: durationFrames - clip.durationFrames,
  })
}
