import { isEmpty, isNil, map, sortBy, sumBy } from 'lodash-es'

import { fitInside, isProjectFull, shiftTrack } from './edits'
import { EDITOR_CLIPS_MAX } from './limits'
import { shiftPoints } from './motion'
import type { SoundStretch } from './sound-analysis'
import {
  clipEndFrame,
  findClip,
  nextOverlap,
  soundFades,
  trackClips,
  transitionFrames,
} from './timeline-math'
import { addTrack, tracksOf } from './track-edits'
import { type EditorClip, type EditorProject, REST_PICTURE } from './types'

/** Shorter leftovers between two pauses are noise, not words. */
const KEEP_MIN_SEC = 0.1

interface FrameSpan {
  from: number
  to: number
}

interface SoundCut {
  project: EditorProject
  clipId: string
  newId: () => string
}

/** Audio track that is free for the whole length of a clip, or null. */
function freeTrack(project: EditorProject, clip: EditorClip): string | null {
  const found = tracksOf(project, 'audio').find((track) => {
    return trackClips(project, track.id).every((other) => {
      return other.startFrame >= clipEndFrame(clip) || clipEndFrame(other) <= clip.startFrame
    })
  })

  return found?.id ?? null
}

/** Sound of a video as a clip of its own, at the same time. Null when there is no room for it. */
export function detachAudio(params: SoundCut): EditorProject | null {
  const { project, clipId, newId } = params
  const clip = findClip(project, clipId)

  if (isNil(clip) || clip.kind !== 'video' || !clip.hasAudio || isProjectFull(project)) {
    return null
  }

  let target = project
  let trackId = freeTrack(target, clip)

  if (isNil(trackId)) {
    target = addTrack(project, 'audio')
    trackId = freeTrack(target, clip)
  }

  if (isNil(trackId)) {
    return null
  }

  // A transition fades the sound by itself. On its own track the clip needs real fades.
  const fades = soundFades(project, clip)

  const sound: EditorClip = {
    ...clip,
    ...REST_PICTURE,
    id: newId(),
    trackId,
    kind: 'audio',
    fadeInFrames: fades.inFrames,
    fadeOutFrames: Math.min(fades.outFrames, clip.durationFrames - fades.inFrames),
    sourceSize: null,
  }

  const clips = target.clips.map((entry) => {
    if (entry.id === clipId) {
      return { ...entry, hasAudio: false, volumePoints: [], beats: [] }
    }

    return entry
  })

  return { ...target, clips: [...clips, sound] }
}

/** Pauses in clip frames, cut to the part of the clip that is not in a transition. */
function pauseSpans(params: PauseParams): FrameSpan[] {
  const { project, clipId, pauses } = params
  const clip = findClip(project, clipId)

  if (isNil(clip)) {
    return []
  }

  const { fps } = project
  const keepMin = Math.max(1, Math.round(KEEP_MIN_SEC * fps))
  const incoming = transitionFrames(project, clip)
  const outgoing = nextOverlap(project, clip)

  // Beside a transition a bit of the clip stays, so the two clips keep their order.
  const first = incoming + keepMin * Math.sign(incoming)
  const last = clip.durationFrames - outgoing - keepMin * Math.sign(outgoing)

  const frameOf = (sourceSec: number): number => {
    return Math.round(((sourceSec - clip.sourceInSec) / clip.speed) * fps)
  }

  const spans = pauses.map((pause): FrameSpan => {
    let from = Math.max(frameOf(pause.fromSec), first)
    let to = Math.min(frameOf(pause.toSec), last)

    // The cut may reach the clip edge, but not leave a sliver there.
    if (first === 0 && from < keepMin) {
      from = 0
    }

    if (last === clip.durationFrames && last - to < keepMin) {
      to = last
    }

    return { from, to }
  })

  return spans.filter((span) => {
    return span.to - span.from >= keepMin
  })
}

interface PauseParams extends SoundCut {
  pauses: SoundStretch[]
}

interface KeepPlan {
  spans: FrameSpan[]
  fps: number
  newId: () => string
}

interface KeptSpan extends FrameSpan {
  fps: number
}

/** One kept part of a clip. Only the outer ends keep a fade. */
function partOf(clip: EditorClip, span: KeptSpan): EditorClip {
  const { from, to, fps } = span
  const isFirst = from === 0
  const isLast = to === clip.durationFrames

  return fitInside({
    ...clip,
    ...shiftPoints(clip, { frames: -from }),
    durationFrames: to - from,
    sourceInSec: clip.sourceInSec + (from / fps) * clip.speed,
    fadeInFrames: clip.fadeInFrames * Number(isFirst),
    fadeOutFrames: clip.fadeOutFrames * Number(isLast),
  })
}

/** Everything between the pauses, side by side. The first part keeps the id and the selection. */
function keptParts(clip: EditorClip, plan: KeepPlan): EditorClip[] {
  const { spans, fps, newId } = plan
  const starts = [0, ...map(spans, 'to')]
  const ends = [...map(spans, 'from'), clip.durationFrames]
  const parts: EditorClip[] = []
  let startFrame = clip.startFrame

  for (const [index, from] of starts.entries()) {
    const to = ends[index] ?? from

    if (to <= from) {
      continue
    }

    const part = partOf(clip, { from, to, fps })

    if (isEmpty(parts)) {
      parts.push({ ...part, startFrame })
    } else {
      parts.push({ ...part, startFrame, id: newId() })
    }

    startFrame += to - from
  }

  return parts
}

export interface PauseResult {
  project: EditorProject
  removed: number
  removedFrames: number

  /** Pauses that stay because the project has no room for more clips. */
  skipped: number
}

/** Cuts pauses out of a clip and moves the rest of its track together. */
export function removePauses(params: PauseParams): PauseResult {
  const { project, clipId, newId } = params
  const clip = findClip(project, clipId)
  const all = pauseSpans(params)
  // Every cut in the middle makes one clip more. The longest pauses go first.
  const room = EDITOR_CLIPS_MAX - project.clips.length

  const chosen = sortBy(all, (span) => {
    return span.from - span.to
  }).slice(0, room)

  const spans = sortBy(chosen, 'from')

  const removedFrames = sumBy(spans, (span) => {
    return span.to - span.from
  })

  if (isNil(clip) || isEmpty(spans) || removedFrames >= clip.durationFrames) {
    return { project, removed: 0, removedFrames: 0, skipped: all.length }
  }

  const joined = keptParts(clip, { spans, fps: project.fps, newId })

  const shifted = shiftTrack(project, {
    trackId: clip.trackId,
    fromFrame: clip.startFrame + 1,
    frames: -removedFrames,
  })

  const others = shifted.clips.filter((entry) => {
    return entry.id !== clip.id
  })

  return {
    project: { ...project, clips: [...others, ...joined] },
    removed: spans.length,
    removedFrames,
    skipped: all.length - spans.length,
  }
}
