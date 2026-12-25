import { isNil } from 'lodash-es'

import { EDITOR_CLIPS_MAX } from './limits'
import { clipEndFrame, findClip, soundFades, trackClips } from './timeline-math'
import { addTrack, tracksOf } from './track-edits'
import { type EditorClip, type EditorProject, REST_PICTURE } from './types'

export interface SoundPart {
  label: string
  sourceRef: string

  /** Where the clip starts in the file. Above zero when a longer split is used again. */
  startSec: number
  durationSec: number
}

interface PlacePartsParams {
  project: EditorProject
  clipId: string
  parts: SoundPart[]
  newId: () => string
}

interface TrackSpot {
  trackId: string
  clip: EditorClip
}

function isFree(project: EditorProject, at: TrackSpot): boolean {
  return trackClips(project, at.trackId).every((other) => {
    return other.startFrame >= clipEndFrame(at.clip) || clipEndFrame(other) <= at.clip.startFrame
  })
}

/** Puts one clip on the first free audio track, or on a new one. Null when there is no room. */
function placeSound(project: EditorProject, clip: EditorClip): EditorProject | null {
  let target = project

  let track = tracksOf(target, 'audio').find(({ id }) => {
    return isFree(project, { trackId: id, clip })
  })

  if (isNil(track)) {
    target = addTrack(project, 'audio')
    track = tracksOf(target, 'audio').at(-1)
  }

  if (isNil(track) || !isFree(target, { trackId: track.id, clip })) {
    return null
  }

  return { ...target, clips: [...target.clips, { ...clip, trackId: track.id }] }
}

/** A video keeps its picture and goes silent. A sound clip makes room for its parts. */
function withoutSound(project: EditorProject, clip: EditorClip): EditorProject {
  const clips = project.clips.flatMap((entry) => {
    if (entry.id !== clip.id) {
      return [entry]
    }

    if (entry.kind === 'audio') {
      return []
    }

    return [{ ...entry, hasAudio: false, volumePoints: [], beats: [] }]
  })

  return { ...project, clips }
}

/**
 * Replaces the sound of a clip with its parts, each on a track of its own at the same time.
 * They keep volume, points, speed and fades, so right after the split nothing sounds different.
 */
export function placeParts(params: PlacePartsParams): EditorProject | null {
  const { project, clipId, parts, newId } = params
  const clip = findClip(project, clipId)

  if (isNil(clip) || !clip.hasAudio) {
    return null
  }

  // A transition fades the sound by itself. On its own track the clip needs real fades.
  const fades = soundFades(project, clip)
  let target: EditorProject | null = withoutSound(project, clip)

  for (const { label, sourceRef, startSec, durationSec } of parts) {
    if (isNil(target) || target.clips.length >= EDITOR_CLIPS_MAX) {
      return null
    }

    target = placeSound(target, {
      ...clip,
      ...REST_PICTURE,
      id: newId(),
      kind: 'audio',
      label,
      sourceRef,
      sourceInSec: startSec,
      sourceDurationSec: durationSec,
      sourceSize: null,
      beats: [],
      fadeInFrames: fades.inFrames,
      fadeOutFrames: Math.min(fades.outFrames, clip.durationFrames - fades.inFrames),
    })
  }

  return target
}
