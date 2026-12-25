import { isNil, sortBy } from 'lodash-es'

import type { ClipFades } from './gain'
import type { EditorClip, EditorProject, EditorTrack } from './types'

export function clipEndFrame(clip: EditorClip): number {
  return clip.startFrame + clip.durationFrames
}

export function projectFrames(project: EditorProject): number {
  return Math.max(0, ...project.clips.map(clipEndFrame))
}

export function projectDurationSec(project: EditorProject): number {
  return projectFrames(project) / project.fps
}

/** Half-open range, so two touching clips are never active together. */
export function isClipActive(clip: EditorClip, frame: number): boolean {
  return frame >= clip.startFrame && frame < clipEndFrame(clip)
}

export function findClip(project: EditorProject, clipId: string | null): EditorClip | null {
  const found = project.clips.find((clip) => {
    return clip.id === clipId
  })

  return found ?? null
}

export function trackOf(project: EditorProject, clip: EditorClip): EditorTrack | null {
  const found = project.tracks.find((track) => {
    return track.id === clip.trackId
  })

  return found ?? null
}

/** Clips of one track by start. */
export function trackClips(project: EditorProject, trackId: string): EditorClip[] {
  const own = project.clips.filter((clip) => {
    return clip.trackId === trackId
  })

  return sortBy(own, 'startFrame')
}

/** Clips in paint order: lower tracks first, then by start. */
export function clipsInOrder(project: EditorProject): EditorClip[] {
  return project.tracks.flatMap((track) => {
    return trackClips(project, track.id)
  })
}

export function previousClip(project: EditorProject, clip: EditorClip): EditorClip | null {
  const clips = trackClips(project, clip.trackId)

  return (
    clips[
      clips.findIndex((entry) => {
        return entry.id === clip.id
      }) - 1
    ] ?? null
  )
}

export function nextClip(project: EditorProject, clip: EditorClip): EditorClip | null {
  const clips = trackClips(project, clip.trackId)

  return (
    clips[
      clips.findIndex((entry) => {
        return entry.id === clip.id
      }) + 1
    ] ?? null
  )
}

/** Length of the transition at the clip start. The overlap itself is the transition. */
export function transitionFrames(project: EditorProject, clip: EditorClip): number {
  const previous = previousClip(project, clip)

  if (isNil(previous)) {
    return 0
  }

  return Math.max(0, clipEndFrame(previous) - clip.startFrame)
}

/** Length of the transition at the clip end. It belongs to the next clip. */
export function nextOverlap(project: EditorProject, clip: EditorClip): number {
  const next = nextClip(project, clip)

  if (isNil(next)) {
    return 0
  }

  return transitionFrames(project, next)
}

/** Sound always crosses over during a transition, whatever the picture does. */
export function soundFades(project: EditorProject, clip: EditorClip): ClipFades {
  return {
    inFrames: Math.max(clip.fadeInFrames, transitionFrames(project, clip)),
    outFrames: Math.max(clip.fadeOutFrames, nextOverlap(project, clip)),
  }
}

/** Solo wins over the other tracks. Mute wins over solo. */
export function trackGain(project: EditorProject, track: EditorTrack): number {
  const hasSolo = project.tracks.some((entry) => {
    return entry.isSolo
  })

  if (track.isMuted || (hasSolo && !track.isSolo)) {
    return 0
  }

  return track.volume
}

interface SourceTimeParams {
  clip: EditorClip
  fps: number
  timelineSec: number
}

/** Source time a clip shows at one timeline time, clamped to the clip. */
export function sourceTimeAt(params: SourceTimeParams): number {
  const { clip, fps, timelineSec } = params
  const offset = timelineSec - clip.startFrame / fps
  const length = clip.durationFrames / fps

  return clip.sourceInSec + Math.min(Math.max(offset, 0), length) * clip.speed
}

interface TimelineTimeParams {
  clip: EditorClip
  fps: number
  sourceSec: number
}

/** Timeline time of one source time. The inverse of `sourceTimeAt`. */
export function timelineTimeAt(params: TimelineTimeParams): number {
  const { clip, fps, sourceSec } = params

  return clip.startFrame / fps + (sourceSec - clip.sourceInSec) / clip.speed
}

/** Frames of unused source before and after a clip. Pictures and titles have no end. */
export function sourceHandles(clip: EditorClip, fps: number): ClipFades {
  if (isNil(clip.sourceDurationSec)) {
    return { inFrames: Infinity, outFrames: Infinity }
  }

  const usedSec = clip.sourceInSec + (clip.durationFrames / fps) * clip.speed
  const restSec = Math.max(0, clip.sourceDurationSec - usedSec)

  return {
    inFrames: Math.floor((clip.sourceInSec / clip.speed) * fps + 0.001),
    outFrames: Math.floor((restSec / clip.speed) * fps + 0.001),
  }
}
