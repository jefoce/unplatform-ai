import { clamp } from 'lodash-es'

import type { BodyPose, PoseLimbs, PoseTurns, TrunkJoint } from './body-pose'
import type { Vec3 } from './camera-moves'
import { change } from './pose-builder'
import { dotVec, slerpVec, unitVec } from './vector'

/** Degrees a joint can bend away from the bone above it. A little more than the ready poses need. */
const ELBOW = 156
const WRIST = 82
const KNEE = 156

const DEG = Math.PI / 180

/** How far a chain of trunk joints turns together: bend, turn and lean. */
interface TurnLimit {
  joints: readonly TrunkJoint[]
  low: Vec3
  high: Vec3
}

const NECK: TurnLimit = {
  joints: ['neck_01', 'head'],
  low: [-62, -88, -45],
  high: [62, 88, 45],
}

const BACK: TurnLimit = {
  joints: ['spine_01', 'spine_02', 'spine_03'],
  low: [-45, -52, -40],
  high: [95, 52, 40],
}

interface ConeParams {
  bone: Vec3

  /** The bone that carries it. */
  above: Vec3
  most: number
}

/** A bone kept inside a cone around the one that carries it. */
function insideCone(params: ConeParams): Vec3 {
  const { bone, above, most } = params
  const angle = Math.acos(clamp(dotVec(unitVec(bone), unitVec(above)), -1, 1)) / DEG

  if (angle <= most) {
    return bone
  }

  return slerpVec(above, bone)(most / angle)
}

function limitedSide(limbs: PoseLimbs, end: 'l' | 'r'): Partial<PoseLimbs> {
  const lower = insideCone({
    bone: limbs[`lowerarm_${end}`],
    above: limbs[`upperarm_${end}`],
    most: ELBOW,
  })

  return {
    [`lowerarm_${end}`]: lower,
    [`hand_${end}`]: insideCone({ bone: limbs[`hand_${end}`], above: lower, most: WRIST }),
    [`calf_${end}`]: insideCone({
      bone: limbs[`calf_${end}`],
      above: limbs[`thigh_${end}`],
      most: KNEE,
    }),
  }
}

/** Scales the joints of a chain back together, so none of them stops alone. */
function limitedTurns(turns: PoseTurns, limit: TurnLimit): PoseTurns {
  const { joints, low, high } = limit

  const shares = [0, 1, 2].map((axis) => {
    const sum = joints.reduce((total, joint) => {
      return total + (turns[joint]?.[axis] ?? 0)
    }, 0)

    if (sum === 0) {
      return 1
    }

    return clamp(sum, low[axis] ?? 0, high[axis] ?? 0) / sum
  })

  if (
    shares.every((share) => {
      return share === 1
    })
  ) {
    return {}
  }

  return Object.fromEntries(
    joints.map((joint) => {
      const turn = turns[joint] ?? [0, 0, 0]

      return [
        joint,
        turn.map((value, axis) => {
          return value * (shares[axis] ?? 1)
        }),
      ]
    }),
  )
}

/** The closest pose a person could take. Poses inside the limits come back unchanged. */
export function withinJoints(pose: BodyPose): BodyPose {
  return change(pose, {
    limbs: { ...limitedSide(pose.limbs, 'l'), ...limitedSide(pose.limbs, 'r') },
    turns: { ...limitedTurns(pose.turns, NECK), ...limitedTurns(pose.turns, BACK) },
  })
}
