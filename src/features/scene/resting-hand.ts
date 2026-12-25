import { clamp } from 'lodash-es'
import { MathUtils, Vector3 } from 'three'

import { bodySide } from '@/core/scene/body-contact'
import type { BodyPose, HandSide } from '@/core/scene/body-pose'
import { change } from '@/core/scene/pose-builder'

import type { Rig } from './rig'

/** A forearm turns about this far to each side. */
const MOST_TWIST = 115

/** The rig was solved with this same pose. */
interface RestingHandParams {
  rig: Rig
  pose: BodyPose
  side: HandSide

  /** Twist of the hand when the drag began. Away from the body it keeps that one. */
  startTwist: number
}

/** Where the palm looks, in character space. */
function palmOf(rig: Rig, side: HandSide): Vector3 {
  const isLeft = side === 'left'
  const end = isLeft ? 'l' : 'r'
  const wrist = rig.place(`hand_${end}`)
  const index = rig.place(`index_01_${end}`).clone().sub(wrist)
  const little = rig.place(`pinky_01_${end}`).clone().sub(wrist)
  const back = index.cross(little).normalize()

  if (isLeft) {
    return back.negate()
  }

  return back
}

/** Turns the palm to the body on the way in, as a hand does before it is laid down. */
export function layHand(params: RestingHandParams): BodyPose {
  const { rig, pose, side, startTwist } = params
  const { outward, closeness } = bodySide({ pose, side, build: rig.build })

  if (closeness === 0) {
    return pose
  }

  const isLeft = side === 'left'
  const limb = isLeft ? 'hand_l' : 'hand_r'
  const axis = new Vector3(...pose.limbs[limb]).normalize()
  const palm = palmOf(rig, side).projectOnPlane(axis).normalize()
  const wanted = new Vector3(...outward).negate().projectOnPlane(axis)

  // Fingers that point at the body have no side to lay down.
  const flatness = wanted.length()

  if (flatness < 0.2) {
    return pose
  }

  const angle = Math.atan2(new Vector3().crossVectors(palm, wanted).dot(axis), palm.dot(wanted))

  const turned = clamp(
    MathUtils.euclideanModulo((pose.twists[limb] ?? 0) + MathUtils.radToDeg(angle) + 180, 360) -
      180,
    -MOST_TWIST,
    MOST_TWIST,
  )

  const twist = MathUtils.lerp(startTwist, turned, closeness * Math.min(1, flatness * 2))

  return change(pose, { twists: { [limb]: twist } })
}
