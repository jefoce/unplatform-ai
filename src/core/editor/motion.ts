import { isEmpty, sortBy } from 'lodash-es'

import { shiftTitle } from './title-cues'
import {
  type EditorClip,
  MOTION_POINTS_MAX,
  MOTION_ZOOM_MAX,
  MOTION_ZOOM_MIN,
  type MotionPoint,
} from './types'
import {
  type LineClock,
  lineText,
  numberText,
  shiftLine,
  valueAt,
  type ValuePoint,
} from './value-line'

export type MotionPose = Omit<MotionPoint, 'frame'>

const REST_MOTION: MotionPose = { x: 0, y: 0, zoom: 1, turn: 0 }

type PoseKey = keyof MotionPose

function poseLine(clip: EditorClip, key: PoseKey): ValuePoint[] {
  return clip.motion.map((point) => {
    return { frame: point.frame, value: point[key] }
  })
}

/** Pose at a clip frame. Flat before the first point and after the last one. */
export function motionAt(clip: EditorClip, frame: number): MotionPose {
  const at = (key: PoseKey): number => {
    return valueAt(poseLine(clip, key), frame) ?? REST_MOTION[key]
  }

  return { x: at('x'), y: at('y'), zoom: at('zoom'), turn: at('turn') }
}

interface MotionTextParams extends LineClock {
  clip: EditorClip
  key: PoseKey
}

/** One part of the pose as an ffmpeg expression. */
export function motionText(params: MotionTextParams): string {
  const { clip, key } = params

  return lineText(poseLine(clip, key), params) ?? numberText(REST_MOTION[key])
}

export function hasTurn(clip: EditorClip): boolean {
  return clip.motion.some((point) => {
    return point.turn !== 0
  })
}

/** Largest zoom of a clip, at least 1. The export keeps that much detail. */
export function motionPeak(clip: EditorClip): number {
  const zooms = clip.motion.map((point) => {
    return point.zoom
  })

  return Math.max(1, ...zooms)
}

function clampPose(pose: MotionPose): MotionPose {
  const clamp = (value: number, limit: number): number => {
    return Math.min(Math.max(value, -limit), limit)
  }

  return {
    x: clamp(pose.x, 4),
    y: clamp(pose.y, 4),
    zoom: Math.min(Math.max(pose.zoom, MOTION_ZOOM_MIN), MOTION_ZOOM_MAX),
    turn: clamp(pose.turn, 720),
  }
}

/** Adds a point, or replaces the one at the same frame. A full list stays as it is. */
export function setMotionPoint(clip: EditorClip, point: MotionPoint): EditorClip {
  const rest = clip.motion.filter((entry) => {
    return entry.frame !== point.frame
  })

  if (rest.length >= MOTION_POINTS_MAX) {
    return clip
  }

  const added = { ...clampPose(point), frame: point.frame }

  return { ...clip, motion: sortBy([...rest, added], 'frame') }
}

/** True when a change of the pose belongs to one moment, not to the whole clip. */
export function isAnimated(clip: EditorClip): boolean {
  return clip.motion.length > 1 || (clip.isMoving && !isEmpty(clip.motion))
}

export function hasMotionPoint(clip: EditorClip, frame: number): boolean {
  return (
    isAnimated(clip) &&
    clip.motion.some((point) => {
      return point.frame === frame
    })
  )
}

/** Starts a movement here, adds a point to it, or takes this one out. */
export function toggleMotionPoint(clip: EditorClip, frame: number): EditorClip {
  if (hasMotionPoint(clip, frame)) {
    return removeMotionPoint(clip, frame)
  }

  const point = { ...motionAt(clip, frame), frame }

  if (isAnimated(clip)) {
    return setMotionPoint(clip, point)
  }

  return { ...clip, isMoving: true, motion: [point] }
}

interface PoseChange {
  frame: number
  change: Partial<MotionPose>
}

/**
 * Changes the pose at a frame. Without movement there is one point for the whole clip.
 * With movement the frame gets a point of its own.
 */
export function changePose(clip: EditorClip, at: PoseChange): EditorClip {
  const pose = { ...motionAt(clip, at.frame), ...at.change }

  if (!isAnimated(clip)) {
    const frame = clip.motion[0]?.frame ?? 0

    return { ...clip, motion: [{ ...clampPose(pose), frame }] }
  }

  return setMotionPoint(clip, { ...pose, frame: at.frame })
}

/** The last point stays as the pose of the whole clip, so the picture never jumps. */
export function removeMotionPoint(clip: EditorClip, frame: number): EditorClip {
  const motion = clip.motion.filter((point) => {
    return point.frame !== frame
  })

  if (isEmpty(motion)) {
    return { ...clip, isMoving: false }
  }

  return { ...clip, motion }
}

export const MOTION_PRESETS = [
  'zoom-in',
  'zoom-out',
  'pan-left',
  'pan-right',
  'rise',
  'tilt',
] as const

export type MotionPreset = (typeof MOTION_PRESETS)[number]

/** Pans zoom in a little, so no edge of the picture comes into view. */
const PRESET_POSES = {
  'zoom-in': [REST_MOTION, { ...REST_MOTION, zoom: 1.25 }],
  'zoom-out': [{ ...REST_MOTION, zoom: 1.25 }, REST_MOTION],
  'pan-left': [
    { ...REST_MOTION, x: 0.08, zoom: 1.2 },
    { ...REST_MOTION, x: -0.08, zoom: 1.2 },
  ],
  'pan-right': [
    { ...REST_MOTION, x: -0.08, zoom: 1.2 },
    { ...REST_MOTION, x: 0.08, zoom: 1.2 },
  ],
  rise: [
    { ...REST_MOTION, y: 0.08, zoom: 1.2 },
    { ...REST_MOTION, y: -0.08, zoom: 1.2 },
  ],
  tilt: [
    { ...REST_MOTION, zoom: 1.2, turn: -3 },
    { ...REST_MOTION, zoom: 1.2, turn: 3 },
  ],
} satisfies Record<MotionPreset, [MotionPose, MotionPose]>

/** Movement over the whole clip. It replaces what was there. */
export function applyMotionPreset(clip: EditorClip, preset: MotionPreset): EditorClip {
  const [from, to] = PRESET_POSES[preset]
  const end = Math.max(1, clip.durationFrames - 1)

  return {
    ...clip,
    isMoving: true,
    motion: [
      { ...from, frame: 0 },
      { ...to, frame: end },
    ],
  }
}

interface PointShift {
  frames: number
  ratio?: number
}

type ClipPoints = Pick<EditorClip, 'volumePoints' | 'motion' | 'lines' | 'title'>

/** Everything that is tied to a clip frame, after the clip start moved or its speed changed. */
export function shiftPoints(clip: EditorClip, shift: PointShift): ClipPoints {
  const { frames, ratio = 1 } = shift
  const by = { frames, ratio }

  return {
    volumePoints: shiftLine(clip.volumePoints, by),
    motion: shiftLine(clip.motion, by),
    lines: clip.lines.map((line) => {
      return { ...line, points: shiftLine(line.points, by) }
    }),
    title: shiftTitle(clip.title, by),
  }
}

export function hasPose(clip: EditorClip): boolean {
  return !isEmpty(clip.motion)
}
