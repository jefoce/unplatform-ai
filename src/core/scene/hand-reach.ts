import { LOWER_ARM, onHead, shoulderOf, UPPER_ARM } from './body-places'
import type { BodyPose, Fingers, HandSide } from './body-pose'
import type { Vec3 } from './camera-moves'
import { solveLimb } from './limb-solver'
import { change } from './pose-builder'
import { addVec, mirrorVec, scaleVec, subVec, unitVec } from './vector'

/** Wrist to the tip of the index finger. */
const HAND = 0.175

/** A hand at the face. Written for the left hand, the right one is its mirror. */
export interface HandReach {
  side: HandSide

  /** Index fingertip on the resting head, in meters. */
  tip: Vec3

  /** Way the fingers point, as seen from the head. */
  point: Vec3
  fingers: Fingers

  /** Degrees the hand turns around that way. */
  twist: number
}

/** Bends one arm so its hand gets to the face, wherever the head is turned. */
export function reach(pose: BodyPose, hand: HandReach): BodyPose {
  const { side, fingers } = hand
  const isLeft = side === 'left'
  const end = isLeft ? 'l' : 'r'

  const own = (vector: Vec3): Vec3 => {
    if (isLeft) {
      return vector
    }

    return mirrorVec(vector)
  }

  const place = onHead(pose)
  const tip = own(hand.tip)
  const knuckles = addVec(tip, scaleVec(unitVec(own(hand.point)), -HAND))
  const root = shoulderOf(pose, side)
  const wrist = place(knuckles)

  // The elbow hangs down and out, as when people touch their own face.
  const { upper, lower } = solveLimb({
    root,
    target: wrist,
    upper: own([0.6, -1, 0.1]),
    lower: own([-0.4, 1, 0.4]),
    upperLength: UPPER_ARM,
    lowerLength: LOWER_ARM,
    bend: own([0.5, -1, 0]),
  })

  const twist = isLeft ? hand.twist : 0 - hand.twist

  return change(pose, {
    limbs: {
      [`upperarm_${end}`]: upper,
      [`lowerarm_${end}`]: lower,
      [`hand_${end}`]: unitVec(subVec(place(tip), wrist)),
    },
    twists: { [`hand_${end}`]: twist },
    [side]: fingers,
  })
}
