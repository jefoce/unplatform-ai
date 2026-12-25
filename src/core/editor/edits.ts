import { isNil, sortBy } from 'lodash-es'

import { EDITOR_CLIPS_MAX } from './limits'
import { shiftPoints } from './motion'
import {
  clipEndFrame,
  findClip,
  nextClip,
  nextOverlap,
  previousClip,
  sourceHandles,
  trackClips,
  transitionFrames,
} from './timeline-math'
import {
  type EditorClip,
  type EditorClipKind,
  type EditorProject,
  type EditorTrack,
  type EditorTrackKind,
} from './types'

/** Sound lives on audio tracks, everything with a picture on video tracks. */
export function trackKindFor(kind: EditorClipKind): EditorTrackKind {
  if (kind === 'audio') {
    return 'audio'
  }

  return 'video'
}

function clamp(value: number, range: readonly [number, number]): number {
  return Math.min(Math.max(value, range[0]), Math.max(range[0], range[1]))
}

/** Keeps fades and volume points inside the clip after its length changed. */
export function fitInside(clip: EditorClip): EditorClip {
  const { durationFrames } = clip
  const fadeInFrames = Math.min(clip.fadeInFrames, durationFrames)

  return {
    ...clip,
    fadeInFrames,
    fadeOutFrames: Math.min(clip.fadeOutFrames, durationFrames - fadeInFrames),
    volumePoints: clip.volumePoints.filter((point) => {
      return point.frame >= 0 && point.frame <= durationFrames
    }),
  }
}

export function replaceClip(project: EditorProject, next: EditorClip): EditorProject {
  const fitted = fitInside(next)

  return patchClips(project, (clip) => {
    if (clip.id === next.id) {
      return fitted
    }

    return clip
  })
}

function patchClips(
  project: EditorProject,
  change: (clip: EditorClip) => EditorClip,
): EditorProject {
  return { ...project, clips: project.clips.map(change) }
}

interface FreeSpotParams {
  others: EditorClip[]
  startFrame: number
  durationFrames: number
}

/** Start of the free gap nearest to the wanted place. The space after the last clip always fits. */
function freeSpot(params: FreeSpotParams): number {
  const { others, startFrame, durationFrames } = params
  const wanted = Math.max(0, startFrame)
  const candidates: number[] = []
  let gapStart = 0

  for (const other of sortBy(others, 'startFrame')) {
    if (other.startFrame - gapStart >= durationFrames) {
      candidates.push(clamp(wanted, [gapStart, other.startFrame - durationFrames]))
    }

    gapStart = Math.max(gapStart, clipEndFrame(other))
  }

  candidates.push(Math.max(wanted, gapStart))

  return (
    sortBy(candidates, (candidate) => {
      return Math.abs(candidate - wanted)
    })[0] ?? gapStart
  )
}

export function isProjectFull(project: EditorProject): boolean {
  return project.clips.length >= EDITOR_CLIPS_MAX
}

/** A full project stays as it is. The server would refuse to save one clip more. */
export function addClip(project: EditorProject, clip: EditorClip): EditorProject {
  if (isProjectFull(project)) {
    return project
  }

  const startFrame = freeSpot({
    others: trackClips(project, clip.trackId),
    startFrame: clip.startFrame,
    durationFrames: clip.durationFrames,
  })

  return { ...project, clips: [...project.clips, fitInside({ ...clip, startFrame })] }
}

interface MoveClipParams {
  project: EditorProject
  clipId: string
  trackId: string
  startFrame: number
}

/** Moves a clip and never covers another one. A wrong track kind keeps the old track. */
export function moveClip(params: MoveClipParams): EditorProject {
  const { project, clipId, startFrame } = params
  const clip = findClip(project, clipId)

  if (isNil(clip)) {
    return project
  }

  const target = project.tracks.find((track) => {
    return track.id === params.trackId && track.kind === trackKindFor(clip.kind)
  })

  const trackId = target?.id ?? clip.trackId

  const others = trackClips(project, trackId).filter((other) => {
    return other.id !== clip.id
  })

  const spot = freeSpot({ others, startFrame, durationFrames: clip.durationFrames })

  return replaceClip(project, { ...clip, trackId, startFrame: spot })
}

/** Side of a clip that a trim moves. */
export type ClipEdge = keyof ClipEdgeFrames

interface ClipEdgeFrames {
  start: number
  end: number
}

interface TrimClipParams {
  project: EditorProject
  clipId: string
  edge: ClipEdge
  frame: number
}

interface TrimParams {
  project: EditorProject
  clip: EditorClip
  frame: number
}

function trimStart(params: TrimParams): EditorClip {
  const { project, clip, frame } = params
  const previous = previousClip(project, clip)
  const overlap = transitionFrames(project, clip)
  let floor = 0

  if (!isNil(previous)) {
    floor = clipEndFrame(previous) - overlap
  }

  const handle = clip.startFrame - sourceHandles(clip, project.fps).inFrames
  // The transition into the next clip must stay inside this one.
  const last = clipEndFrame(clip) - nextOverlap(project, clip) - 1
  const start = clamp(frame, [Math.max(floor, handle), last])
  const delta = start - clip.startFrame

  return {
    ...clip,
    startFrame: start,
    durationFrames: clip.durationFrames - delta,
    sourceInSec: Math.max(0, clip.sourceInSec + (delta / project.fps) * clip.speed),
    ...shiftPoints(clip, { frames: -delta }),
  }
}

function trimEnd(params: TrimParams): EditorClip {
  const { project, clip, frame } = params
  const next = nextClip(project, clip)
  let ceiling = Infinity

  if (!isNil(next)) {
    ceiling = next.startFrame + transitionFrames(project, next)
  }

  const handle = clipEndFrame(clip) + sourceHandles(clip, project.fps).outFrames
  const first = clip.startFrame + transitionFrames(project, clip) + 1
  const end = clamp(frame, [first, Math.min(ceiling, handle)])

  return { ...clip, durationFrames: end - clip.startFrame }
}

export function trimClip(params: TrimClipParams): EditorProject {
  const { project, clipId, edge, frame } = params
  const clip = findClip(project, clipId)

  if (isNil(clip)) {
    return project
  }

  const trim = edge === 'start' ? trimStart : trimEnd

  return replaceClip(project, trim({ project, clip, frame: Math.round(frame) }))
}

interface TrackShift {
  trackId: string
  fromFrame: number
  frames: number
}

/** Moves every clip of a track that starts at or after a frame. */
export function shiftTrack(project: EditorProject, shift: TrackShift): EditorProject {
  const { trackId, fromFrame, frames } = shift

  return patchClips(project, (clip) => {
    if (clip.trackId !== trackId || clip.startFrame < fromFrame) {
      return clip
    }

    return { ...clip, startFrame: Math.max(0, clip.startFrame + frames) }
  })
}

interface RemoveOptions {
  clipId: string
  isRipple: boolean
}

/** Removes a clip. Ripple closes the hole it leaves. */
export function removeClip(project: EditorProject, options: RemoveOptions): EditorProject {
  const clip = findClip(project, options.clipId)

  if (isNil(clip)) {
    return project
  }

  // The neighbors meet in a hard cut. A transition made for this clip may not fit them.
  const overlaps = transitionFrames(project, clip) + nextOverlap(project, clip)
  const freed = clip.durationFrames - overlaps

  const rest = {
    ...project,
    clips: project.clips.filter((entry) => {
      return entry.id !== clip.id
    }),
  }

  if (!options.isRipple) {
    return rest
  }

  return shiftTrack(rest, {
    trackId: clip.trackId,
    fromFrame: clip.startFrame + 1,
    frames: -freed,
  })
}

export function patchTrack(
  project: EditorProject,
  next: Partial<EditorTrack> & Pick<EditorTrack, 'id'>,
): EditorProject {
  const tracks = project.tracks.map((track) => {
    if (track.id === next.id) {
      return { ...track, ...next }
    }

    return track
  })

  return { ...project, tracks }
}
