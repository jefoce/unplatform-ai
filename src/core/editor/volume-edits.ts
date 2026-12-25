import { isEmpty, isNil, sortBy } from 'lodash-es'

import { replaceClip } from './edits'
import { lineGainAt } from './gain'
import { clipEndFrame, findClip } from './timeline-math'
import {
  type EditorClip,
  type EditorProject,
  MAX_GAIN,
  MAX_VOLUME_POINTS,
  type VolumePoint,
} from './types'

const DUCK_GAIN = 0.25
const DUCK_RAMP_SEC = 0.25

/** Adds a point on the line, so adding one never changes the sound. */
export function addVolumePoint(clip: EditorClip, frame: number): EditorClip {
  const spot = Math.round(Math.min(Math.max(0, frame), clip.durationFrames))

  const rest = clip.volumePoints.filter((point) => {
    return point.frame !== spot
  })

  if (rest.length >= MAX_VOLUME_POINTS) {
    return clip
  }

  const gain = lineGainAt(clip.volumePoints, spot)

  return { ...clip, volumePoints: sortBy([...rest, { frame: spot, gain }], 'frame') }
}

interface PointMove {
  index: number
  frame: number
  gain: number
}

/** Moves one point. It stops at its neighbors, so the order never changes. */
export function moveVolumePoint(clip: EditorClip, move: PointMove): EditorClip {
  const { index } = move
  const before = clip.volumePoints[index - 1]
  const after = clip.volumePoints[index + 1]
  const floor = (before?.frame ?? -1) + 1
  const ceiling = (after?.frame ?? clip.durationFrames + 1) - 1
  const frame = Math.round(Math.min(Math.max(move.frame, floor), ceiling))
  const gain = Math.min(Math.max(0, move.gain), MAX_GAIN)

  return { ...clip, volumePoints: clip.volumePoints.with(index, { frame, gain }) }
}

export function removeVolumePoint(clip: EditorClip, index: number): EditorClip {
  const volumePoints = clip.volumePoints.filter((_, at) => {
    return at !== index
  })

  return { ...clip, volumePoints }
}

interface VolumeChange {
  frame: number
  volume: number
}

/** Loudness from the slider and its points at a clip frame. */
export function volumeAt(clip: EditorClip, frame: number): number {
  return clip.volume * lineGainAt(clip.volumePoints, frame)
}

/** One volume for the whole clip, or a point at this frame once the line has points. */
export function changeVolume(clip: EditorClip, change: VolumeChange): EditorClip {
  const { frame, volume } = change

  if (isEmpty(clip.volumePoints)) {
    return { ...clip, volume }
  }

  // A silent clip has no line to bend, so its slider wakes up first.
  const base = clip.volume > 0 ? clip.volume : 1
  const added = addVolumePoint({ ...clip, volume: base }, frame)

  const volumePoints = added.volumePoints.map((point) => {
    if (point.frame === frame) {
      return { ...point, gain: Math.min(volume / base, MAX_GAIN) }
    }

    return point
  })

  return { ...added, volumePoints }
}

export function toggleVolumePoint(clip: EditorClip, frame: number): EditorClip {
  const index = clip.volumePoints.findIndex((point) => {
    return point.frame === frame
  })

  if (index === -1) {
    return addVolumePoint(clip, frame)
  }

  if (clip.volumePoints.length === 1) {
    return { ...clip, volume: volumeAt(clip, frame), volumePoints: [] }
  }

  return removeVolumePoint(clip, index)
}

interface FrameRange {
  from: number
  to: number
}

/** Stretches of other audio tracks over a clip, in clip frames, joined when they nearly touch. */
function voiceRanges(project: EditorProject, clip: EditorClip): FrameRange[] {
  const ramp = Math.round(DUCK_RAMP_SEC * project.fps)

  const others = project.clips.filter((other) => {
    const isOther = other.kind === 'audio' && other.trackId !== clip.trackId

    return isOther && other.startFrame < clipEndFrame(clip) && clipEndFrame(other) > clip.startFrame
  })

  const ranges: FrameRange[] = []

  for (const other of sortBy(others, 'startFrame')) {
    const from = other.startFrame - clip.startFrame
    const to = clipEndFrame(other) - clip.startFrame
    const last = ranges.at(-1)

    if (!isNil(last) && from - last.to <= ramp * 2) {
      last.to = Math.max(last.to, to)
    } else {
      ranges.push({ from, to })
    }
  }

  return ranges
}

/** Lowers a clip wherever another audio track plays, with short ramps around it. */
export function duckClip(project: EditorProject, clipId: string): EditorProject {
  const clip = findClip(project, clipId)

  if (isNil(clip)) {
    return project
  }

  const ranges = voiceRanges(project, clip)

  if (isEmpty(ranges)) {
    return project
  }

  const ramp = Math.round(DUCK_RAMP_SEC * project.fps)

  const points = ranges.flatMap(({ from, to }): VolumePoint[] => {
    return [
      { frame: from - ramp, gain: 1 },
      { frame: from, gain: DUCK_GAIN },
      { frame: to, gain: DUCK_GAIN },
      { frame: to + ramp, gain: 1 },
    ]
  })

  // A range that starts before the clip still needs its low value at the clip edge.
  const edges = [0, clip.durationFrames].map((frame): VolumePoint => {
    return { frame, gain: lineGainAt(points, frame) }
  })

  const inside = points.filter((point) => {
    return point.frame > 0 && point.frame < clip.durationFrames
  })

  const volumePoints = sortBy([...inside, ...edges], 'frame').slice(0, MAX_VOLUME_POINTS)

  return replaceClip(project, { ...clip, volumePoints })
}
