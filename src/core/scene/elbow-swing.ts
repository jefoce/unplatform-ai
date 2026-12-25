import { minBy } from 'lodash-es'

import { outOfBars } from './arm-bars'
import { grownBy } from './body-build'
import { armPlaces } from './body-places'
import type { BodyPose, HandSide } from './body-pose'
import { type PosedBody, pushOut } from './body-shape'
import type { Vec3 } from './camera-moves'
import { type ArmBars, armBars } from './limb-bars'
import { change } from './pose-builder'
import { addVec, crossVec, dotVec, lengthVec, scaleVec, subVec, unitVec } from './vector'

/** Flesh around the arm at each place that can touch the body. */
const ARM_SIZES = { elbow: 0.038, forearm: 0.036, wrist: 0.028, palm: 0.02, fingers: 0.011 }

/** The same for the build of this person. */
export function armSizes(body: PosedBody): typeof ARM_SIZES {
  const { build } = body

  return {
    elbow: ARM_SIZES.elbow + grownBy(build, 'elbow'),
    forearm: ARM_SIZES.forearm + grownBy(build, 'forearm'),
    wrist: ARM_SIZES.wrist + grownBy(build, 'wrist'),
    palm: ARM_SIZES.palm + grownBy(build, 'palm'),
    fingers: ARM_SIZES.fingers + grownBy(build, 'fingers'),
  }
}

/** Closer than this the skin counts as touching. */
export const TOUCH = 0.0008

export interface ArmParams {
  pose: BodyPose
  side: HandSide
  body: PosedBody
}

/** Where elbows have room: out to the side and a little to the front. */
const OUT_LEFT: Vec3 = [1, 0.1, 0.4]
const OUT_RIGHT: Vec3 = [-1, 0.1, 0.4]

/** Deeper than this an arm does not pass. */
export const CLEAR = 0.003

const SWING_STEP = 10
const MOST_SWING = 200
const DEG = Math.PI / 180

/** How deep the elbow and the forearm are. The hand itself is not asked. */
function forearmDepth(elbow: Vec3, params: ForearmParams): number {
  const { wrist, body, arm } = params
  const line = subVec(wrist, elbow)
  const sizes = armSizes(body)

  const own = { ...arm, upper: { ...arm.upper, to: elbow }, lower: { ...arm.lower, from: elbow } }

  return Math.max(
    outOfBars(own, body).depth,
    lengthVec(pushOut({ place: elbow, size: sizes.elbow }, body)),
    lengthVec(pushOut({ place: addVec(elbow, scaleVec(line, 0.4)), size: sizes.forearm }, body)),
    lengthVec(pushOut({ place: addVec(elbow, scaleVec(line, 0.72)), size: sizes.wrist }, body)),
  )
}

interface ForearmParams {
  wrist: Vec3
  arm: ArmBars
  body: PosedBody
}

interface Swing {
  elbow: Vec3
  depth: number
}

/** The smallest swing that takes the forearm out of the body, or the best one there is. */
function leastSwing(elbowAt: (degrees: number) => Vec3, params: ForearmParams): Swing {
  const depthAt = (degrees: number): number => {
    return forearmDepth(elbowAt(degrees), params)
  }

  let swing = 0
  let least = depthAt(0)

  for (let degrees = SWING_STEP; degrees <= MOST_SWING && least > TOUCH; degrees += SWING_STEP) {
    const depth = depthAt(degrees)

    if (depth < least) {
      least = depth
      swing = degrees
    }
  }

  // Back to the first angle that is free, so the elbow follows the hand without steps.
  for (let step = SWING_STEP / 2; step > 0.2 && swing > 0; step /= 2) {
    if (depthAt(swing - step) <= Math.max(least, TOUCH)) {
      swing -= step
    }
  }

  return { elbow: elbowAt(swing), depth: least }
}

/**
 * The hand stays and the elbow swings around the line from the shoulder to the hand,
 * out to the side, only as far as the body needs. So people reach across their belly.
 */
export function withFreeElbow(params: ArmParams): BodyPose {
  const { pose, side, body } = params
  const isLeft = side === 'left'
  const end = isLeft ? 'l' : 'r'
  const { shoulder, elbow, wrist } = armPlaces(pose, side)
  const arm = armBars({ pose, side, build: body.build })
  const axis = unitVec(subVec(wrist, shoulder))
  const out = subVec(elbow, shoulder)
  const along = scaleVec(axis, dotVec(out, axis))
  const bent = subVec(out, along)
  const across = crossVec(axis, bent)
  const outward: Vec3 = isLeft ? OUT_LEFT : OUT_RIGHT
  const isOutward = dotVec(across, outward) >= 0
  const first = isOutward ? 1 : -1

  const swungTo = (way: number): Swing => {
    const elbowAt = (degrees: number): Vec3 => {
      const angle = degrees * DEG * way

      return addVec(
        addVec(shoulder, along),
        addVec(scaleVec(bent, Math.cos(angle)), scaleVec(across, Math.sin(angle))),
      )
    }

    return leastSwing(elbowAt, { wrist, body, arm })
  }

  let best = swungTo(first)

  if (best.depth > CLEAR) {
    // Over the other side, when there is no room outside.
    best = minBy([best, swungTo(-first)], 'depth') ?? best
  }

  return change(pose, {
    limbs: {
      [`upperarm_${end}`]: unitVec(subVec(best.elbow, shoulder)),
      [`lowerarm_${end}`]: unitVec(subVec(wrist, best.elbow)),
    },
  })
}
