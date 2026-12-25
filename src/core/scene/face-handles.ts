import { clamp } from 'lodash-es'

import type { BodyPose } from './body-pose'
import { controlValue, type FaceControl, setControl } from './face-controls'
import type { FaceShape } from './face-shapes'
import { change } from './pose-builder'
import type { FaceWeights } from './scene-preset'

/** How far a drag goes for the full shape, in meters on a life-size head. */
const REACH = 0.02

/** Small muscles move less, the jaw more, so a dot stays close to the pointer. */
const REACHES: readonly [start: string, reach: number][] = [
  ['chin', 0.04],
  ['gaze', 0.014],
  ['upper-lid', 0.012],
  ['lower-lid', 0.01],
  ['brow', 0.013],
  ['nose', 0.01],
]

function reachOf(id: string): number {
  const own = REACHES.find(([start]) => {
    return id.startsWith(start)
  })

  return own?.[1] ?? REACH
}

/** A dot on the face. Dragging it to the person's left or up moves the `more` shapes. */
export interface FaceHandle {
  id: string
  title: string

  /** Point of the face scan it sits on. */
  vertex: number
  side: FaceControl | null
  height: FaceControl | null

  /** The same dot on the other half of the face. */
  mirrorId: string | null
}

type Shapes = readonly FaceShape[]

/** `more` first, then `less`. */
type Axis = [more: Shapes, less: Shapes] | null

type HandleRow = [id: string, title: string, vertex: number, side: Axis, height: Axis]

function axisControl(id: string, axis: Axis): FaceControl | null {
  if (!axis) {
    return null
  }

  const [more, less] = axis

  return { id, title: id, more, less }
}

function handle(row: HandleRow): FaceHandle {
  const [id, title, vertex, side, height] = row

  return {
    id,
    title,
    vertex,
    side: axisControl(`${id}-side`, side),
    height: axisControl(`${id}-height`, height),
    mirrorId: null,
  }
}

function other(shapes: Shapes): Shapes {
  return shapes.map((shape) => {
    return shape.replace('Left', 'Right') as FaceShape
  })
}

function mirrorAxis(axis: Axis, isSide: boolean): Axis {
  if (!axis) {
    return null
  }

  const [more, less] = axis

  // Outwards is the other way on the other half.
  if (isSide) {
    return [other(less), other(more)]
  }

  return [other(more), other(less)]
}

/** A dot on both halves. The row describes the person's left one. */
function pair(row: HandleRow, rightVertex: number): FaceHandle[] {
  const [id, title, vertex, side, height] = row
  const left = handle([`${id}-left`, title, vertex, side, height])

  const right = handle([
    `${id}-right`,
    title,
    rightVertex,
    mirrorAxis(side, true),
    mirrorAxis(height, false),
  ])

  return [
    { ...left, mirrorId: right.id },
    { ...right, mirrorId: left.id },
  ]
}

const GAZE_SIDE: Axis = [
  ['eyeLookOutLeft', 'eyeLookInRight'],
  ['eyeLookInLeft', 'eyeLookOutRight'],
]

const GAZE_HEIGHT: Axis = [
  ['eyeLookUpLeft', 'eyeLookUpRight'],
  ['eyeLookDownLeft', 'eyeLookDownRight'],
]

export const FACE_HANDLES: readonly FaceHandle[] = [
  ...pair(
    [
      'mouth',
      'Mouth corner: smile, frown, wide, kiss',
      6213,
      [['mouthStretchLeft'], ['mouthPucker']],
      [['mouthSmileLeft'], ['mouthFrownLeft']],
    ],
    5708,
  ),
  handle([
    'upper-lip',
    'Upper lip: show teeth, move the mouth sideways',
    0,
    [['mouthLeft'], ['mouthRight']],
    [['mouthUpperUpLeft', 'mouthUpperUpRight'], ['mouthRollUpper']],
  ]),
  handle([
    'lower-lip',
    'Lower lip: show teeth, pout',
    5518,
    null,
    [['mouthShrugLower'], ['mouthLowerDownLeft', 'mouthLowerDownRight']],
  ]),
  handle(['chin', 'Jaw: open, move sideways', 966, [['jawLeft'], ['jawRight']], [[], ['jawOpen']]]),
  ...pair(
    ['cheek', 'Cheek: lift, puff', 3417, [['cheekPuff'], []], [['cheekSquintLeft'], []]],
    1199,
  ),
  ...pair(['nose', 'Nose: wrinkle', 5323, null, [['noseSneerLeft'], []]], 4865),
  ...pair(['lower-lid', 'Lower lid: squint', 3768, null, [['eyeSquintLeft'], []]], 1554),
  ...pair(
    ['upper-lid', 'Upper lid: wide, closed', 4190, null, [['eyeWideLeft'], ['eyeBlinkLeft']]],
    1990,
  ),
  handle(['gaze-left', 'Eyes: where the person looks', 21458, GAZE_SIDE, GAZE_HEIGHT]),
  handle(['gaze-right', 'Eyes: where the person looks', 23028, GAZE_SIDE, GAZE_HEIGHT]),
  ...pair(
    ['brow-inner', 'Inner brow: worry, frown', 3615, null, [['browInnerUp'], ['browDownLeft']]],
    1401,
  ),
  ...pair(
    ['brow-outer', 'Outer brow: raise, lower', 2526, null, [['browOuterUpLeft'], ['browDownLeft']]],
    285,
  ),
]

/** Sits on the forehead and turns the head instead of moving a muscle. */
export const HEAD_HANDLE: FaceHandle = handle(['head', 'Head: turn and nod', 1643, null, null])

export function faceHandle(id: string | null): FaceHandle | null {
  return (
    FACE_HANDLES.find((candidate) => {
      return candidate.id === id
    }) ?? null
  )
}

interface DragFaceParams {
  weights: FaceWeights
  handle: FaceHandle

  /** Way the dot was dragged, to the person's left and up, in meters. */
  side: number
  height: number

  /** Moves the other half of the face along. */
  isMirrored: boolean
}

interface AxisDrag {
  item: FaceControl | null
  start: FaceWeights
  way: number
}

function dragAxis(weights: FaceWeights, drag: AxisDrag): FaceWeights {
  const { item, start, way } = drag

  if (!item) {
    return weights
  }

  const value = clamp(controlValue(start, item) + way / reachOf(item.id), -1, 1)

  return setControl({ weights, item, value })
}

/** Face after a drag, counted from the face at the start of the drag. */
export function dragFace(params: DragFaceParams): FaceWeights {
  const { weights, handle: held, side, height, isMirrored } = params
  const mirrorId = isMirrored ? held.mirrorId : null
  const mirror = faceHandle(mirrorId)

  let next = dragAxis(weights, { item: held.side, start: weights, way: side })

  next = dragAxis(next, { item: held.height, start: weights, way: height })

  if (mirror) {
    next = dragAxis(next, { item: mirror.side, start: weights, way: -side })
    next = dragAxis(next, { item: mirror.height, start: weights, way: height })
  }

  return next
}

const HEAD_RADIUS = 0.1
const MAX_TURN_DEG = 60

interface DragHeadParams {
  pose: BodyPose
  side: number
  height: number
}

/** Head after a drag of its dot, as if it was a ball. */
export function dragHead(params: DragHeadParams): BodyPose {
  const { pose, side, height } = params
  const [bend, turn, lean] = pose.turns.head ?? [0, 0, 0]
  const degrees = 180 / Math.PI / HEAD_RADIUS

  return change(pose, {
    turns: {
      head: [
        clamp(bend - height * degrees, -MAX_TURN_DEG, MAX_TURN_DEG),
        clamp(turn + side * degrees, -MAX_TURN_DEG, MAX_TURN_DEG),
        lean,
      ],
    },
  })
}
