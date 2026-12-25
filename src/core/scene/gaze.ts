import { clamp } from 'lodash-es'

import { trunkPart } from './body-places'
import type { BodyPose } from './body-pose'
import type { Vec3 } from './camera-moves'
import { chance } from './chance'
import { eyeShapes } from './eye-turn'
import { withinJoints } from './joint-limits'
import { change } from './pose-builder'
import type { FaceWeights } from './scene-preset'
import { EYE, EYE_HEIGHT, EYE_SIDE } from './skin-field'
import { addVec, dotVec, subVec } from './vector'

const DEG = 180 / Math.PI

/** Between the eyes. */
export const EYES_MIDDLE: Vec3 = [0, EYE[1], EYE[2]]

/** The eyes do small turns alone, the head takes most of the rest. In degrees. */
const EYES_ALONE = { side: 8, height: 6 } as const
const HEAD_SHARE = { side: 0.85, height: 0.6 } as const
const HEAD_LIMIT = { side: 74, height: 34 } as const

/** Nobody looks at what is behind them. The look lets go between these angles. */
const LETS_GO = 105
const GONE = 140

/** Eyes never stand still: they jump by a tiny bit, more than once a second. */
const JUMPS_PER_SECOND = 1.4
const JUMP = 1.1 / DEG

/** In radians, to the left of the person and up. */
interface Way {
  side: number
  height: number
}

interface LookLine {
  from: Vec3
  to: Vec3
}

/** The way from a spot on the head to a place, as the head sees it. */
function wayTo(pose: BodyPose, look: LookLine): Way {
  const { from, to } = look
  const skull = trunkPart(pose, 'skull')
  const origin = skull(from)
  const way = subVec(to, origin)

  const [x, y, z] = (
    [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ] as [Vec3, Vec3, Vec3]
  ).map((axis) => {
    return dotVec(way, subVec(skull(addVec(from, axis)), origin))
  }) as [number, number, number]

  return { side: Math.atan2(x, z), height: Math.atan2(y, Math.hypot(x, z)) }
}

function headPart(deg: number, axis: keyof Way): number {
  const over = Math.max(0, Math.abs(deg) - EYES_ALONE[axis]) * HEAD_SHARE[axis]

  return Math.sign(deg) * Math.min(over, HEAD_LIMIT[axis])
}

interface GazeParams {
  pose: BodyPose

  /** Place to look at, in the space of the pose. */
  target: Vec3
  seconds: number
  seed: number
}

interface Gaze {
  pose: BodyPose
  eyes: FaceWeights
}

/** True for a place too far around to look at without turning the whole body. */
export function isBehind(place: Vec3): boolean {
  return Math.abs(Math.atan2(place[0], place[2])) * DEG > LETS_GO
}

/** Turns the head towards a place and then points each eye at it. */
export function lookTo(params: GazeParams): Gaze {
  const { pose, target, seconds, seed } = params
  const first = wayTo(pose, { from: EYES_MIDDLE, to: target })
  const [side, height] = [first.side * DEG, first.height * DEG]
  const hold = clamp((GONE - Math.abs(side)) / (GONE - LETS_GO), 0, 1)

  const half: Vec3 = [
    (-headPart(height, 'height') * hold) / 2,
    (headPart(side, 'side') * hold) / 2,
    0,
  ]

  const turned = withinJoints(
    change(pose, {
      turns: {
        neck_01: addVec(pose.turns.neck_01 ?? [0, 0, 0], half),
        head: addVec(pose.turns.head ?? [0, 0, 0], half),
      },
    }),
  )

  const jump = Math.floor(seconds * JUMPS_PER_SECOND + seed)

  const [left, right] = [1, -1].map((end) => {
    const way = wayTo(turned, { from: [EYE[0] * end, EYE[1], EYE[2]], to: target })

    return {
      side: ((way.side + (chance(jump) * 2 - 1) * JUMP) / EYE_SIDE) * hold,
      height: ((way.height + (chance(jump + 50) * 2 - 1) * JUMP) / EYE_HEIGHT) * hold,
    }
  }) as [Way, Way]

  return { pose: turned, eyes: eyeShapes(left, right) }
}
