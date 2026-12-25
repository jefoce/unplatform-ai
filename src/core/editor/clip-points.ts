import { clamp, isEmpty, map, sortBy, uniq } from 'lodash-es'

import { hasMotionPoint, isAnimated, motionAt, removeMotionPoint } from './motion'
import { type SettingId, settingLabel } from './setting-ids'
import { settingAt, toggleSettingPoint } from './setting-points'
import type { EditorClip } from './types'
import type { LinePoint } from './value-line'

/** Frames with a point of any setting, inside the clip. */
export function pointFrames(clip: EditorClip): number[] {
  const frames = clip.lines.flatMap((line) => {
    return map(line.points, 'frame')
  })

  if (isAnimated(clip)) {
    frames.push(...map(clip.motion, 'frame'))
  }

  return sortBy(
    uniq(frames).filter((frame) => {
      return frame >= 0 && frame < clip.durationFrames
    }),
  )
}

function settingsAt(clip: EditorClip, frame: number): SettingId[] {
  return clip.lines
    .filter((line) => {
      return line.points.some((point) => {
        return point.frame === frame
      })
    })
    .map((line) => {
      return line.setting
    })
}

/** Names of the settings with a point at a frame. */
export function pointLabels(clip: EditorClip, frame: number): string[] {
  const labels = settingsAt(clip, frame).map(settingLabel)

  if (hasMotionPoint(clip, frame)) {
    labels.unshift('Motion')
  }

  return labels
}

interface PointsMove {
  frame: number
  toFrame: number
}

/** Moves all points of one frame together. They stop one frame before their neighbors. */
export function movePointsAt(clip: EditorClip, move: PointsMove): EditorClip {
  const frames = pointFrames(clip)
  const place = frames.indexOf(move.frame)

  if (place === -1) {
    return clip
  }

  const floor = (frames[place - 1] ?? -1) + 1
  const ceiling = (frames[place + 1] ?? clip.durationFrames) - 1
  const frame = Math.round(clamp(move.toFrame, floor, Math.max(floor, ceiling)))

  const moved = <T extends LinePoint>(points: readonly T[]): T[] => {
    return points.map((point) => {
      if (point.frame === move.frame) {
        return { ...point, frame }
      }

      return point
    })
  }

  return {
    ...clip,
    motion: moved(clip.motion),
    lines: clip.lines.map((line) => {
      return { ...line, points: moved(line.points) }
    }),
  }
}

export function removePointsAt(clip: EditorClip, frame: number): EditorClip {
  const next = settingsAt(clip, frame).reduce((current, setting) => {
    return toggleSettingPoint(current, { setting, frame })
  }, clip)

  if (hasMotionPoint(clip, frame)) {
    return removeMotionPoint(next, frame)
  }

  return next
}

/** Drops every point and keeps what the clip shows at this frame. */
export function clearPoints(clip: EditorClip, frame: number): EditorClip {
  let next = clip

  for (const { setting } of clip.lines) {
    const value = settingAt(clip, { setting, frame })
    const lines = [{ setting, points: [{ frame, value }] }]

    next = toggleSettingPoint({ ...next, lines }, { setting, frame })
  }

  if (isEmpty(clip.motion)) {
    return next
  }

  return { ...next, isMoving: false, motion: [{ ...motionAt(clip, frame), frame: 0 }] }
}

interface PointSearch {
  frame: number
  step: 1 | -1
}

/** Nearest point before or after a frame. */
export function pointNear(clip: EditorClip, from: PointSearch): number | null {
  const { frame, step } = from
  const frames = pointFrames(clip)

  if (step === 1) {
    return (
      frames.find((entry) => {
        return entry > frame
      }) ?? null
    )
  }

  return (
    frames.findLast((entry) => {
      return entry < frame
    }) ?? null
  )
}
