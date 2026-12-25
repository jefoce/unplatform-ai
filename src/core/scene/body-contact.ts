import { bodyForArm, handOutOfBars, outOfBars } from './arm-bars'
import type { BodyBuild } from './body-build'
import { armPlaces, LOWER_ARM, UPPER_ARM } from './body-places'
import type { BodyPose, HandSide } from './body-pose'
import { type Ball, bodyOf, NOWHERE, pushOut, together } from './body-shape'
import type { Vec3 } from './camera-moves'
import { type ArmParams, armSizes, CLEAR, TOUCH, withFreeElbow } from './elbow-swing'
import { armBars } from './limb-bars'
import { solveLimb } from './limb-solver'
import { change } from './pose-builder'
import { addVec, dotVec, lengthVec, scaleVec, subVec, unitVec } from './vector'

const PALM_LENGTH = 0.085
const HAND_LENGTH = 0.165

const ROUNDS = 10

/** Where an elbow goes when the arm is straight: back and a little out. */
const ELBOW_BACK: Vec3 = [0, -0.3, -1]

/** One round of moving an arm out. Null when it touches nothing. */
function freedOnce(params: ArmParams): BodyPose | null {
  const { pose, side, body } = params
  const sizes = armSizes(body)
  const isLeft = side === 'left'
  const end = isLeft ? 'l' : 'r'
  const { shoulder, elbow, wrist } = armPlaces(pose, side)
  const hand = unitVec(pose.limbs[`hand_${end}`])
  const middle = scaleVec(addVec(elbow, wrist), 0.5)
  const tip = addVec(wrist, scaleVec(hand, HAND_LENGTH))
  const bars = outOfBars(armBars({ pose, side, build: body.build }), body)
  const byElbow = together([pushOut({ place: elbow, size: sizes.elbow }, body), bars.elbow])

  const byWrist = together([
    pushOut({ place: wrist, size: sizes.wrist }, body),
    pushOut({ place: addVec(wrist, scaleVec(hand, PALM_LENGTH)), size: sizes.palm }, body),
    scaleVec(pushOut({ place: middle, size: sizes.forearm }, body), 1.5),
    bars.wrist,
  ])

  const byTip = pushOut({ place: tip, size: sizes.fingers }, body)
  const most = Math.max(lengthVec(byElbow), lengthVec(byWrist), lengthVec(byTip))

  if (most < TOUCH) {
    return null
  }

  const { upper, lower } = solveLimb({
    root: shoulder,
    target: addVec(wrist, byWrist),
    upper: subVec(addVec(elbow, byElbow), shoulder),
    lower: subVec(wrist, addVec(elbow, byElbow)),
    upperLength: UPPER_ARM,
    lowerLength: LOWER_ARM,
    bend: ELBOW_BACK,
  })

  // The hand turns only as far as moving the whole arm did not already help.
  const rest = subVec(byTip, byWrist)
  const isDeeper = dotVec(rest, byTip) > 0
  const turn = isDeeper ? rest : NOWHERE

  return change(pose, {
    limbs: {
      [`upperarm_${end}`]: upper,
      [`lowerarm_${end}`]: lower,
      [`hand_${end}`]: unitVec(addVec(scaleVec(hand, HAND_LENGTH), turn)),
    },
  })
}

/** Moves only the hand out, with the elbow going along. */
function withFreeHand(params: ArmParams): BodyPose {
  const { pose, side, body } = params
  const sizes = armSizes(body)
  const isLeft = side === 'left'
  const end = isLeft ? 'l' : 'r'
  const { shoulder, wrist } = armPlaces(pose, side)
  const hand = unitVec(pose.limbs[`hand_${end}`])
  const arm = armBars({ pose, side, build: body.build })
  let place = wrist

  for (let round = 0; round < ROUNDS; round += 1) {
    const moved = subVec(place, wrist)
    const own = { ...arm.hand, from: place, to: addVec(arm.hand.to, moved) }

    const push = together([
      handOutOfBars(own, body),
      pushOut({ place, size: sizes.wrist }, body),
      pushOut({ place: addVec(place, scaleVec(hand, PALM_LENGTH)), size: sizes.palm }, body),
    ])

    if (lengthVec(push) < TOUCH) {
      break
    }

    place = addVec(place, push)
  }

  const { upper, lower } = solveLimb({
    root: shoulder,
    target: place,
    upper: pose.limbs[`upperarm_${end}`],
    lower: pose.limbs[`lowerarm_${end}`],
    upperLength: UPPER_ARM,
    lowerLength: LOWER_ARM,
    bend: ELBOW_BACK,
  })

  return change(pose, { limbs: { [`upperarm_${end}`]: upper, [`lowerarm_${end}`]: lower } })
}

/** How deep the deepest place of an arm is, in meters. */
function depthOf(pose: BodyPose, params: Pick<ArmParams, 'side' | 'body'>): number {
  const { side, body } = params
  const sizes = armSizes(body)
  const isLeft = side === 'left'
  const end = isLeft ? 'l' : 'r'
  const { elbow, wrist } = armPlaces(pose, side)
  const hand = unitVec(pose.limbs[`hand_${end}`])

  const balls: Ball[] = [
    { place: elbow, size: sizes.elbow },
    { place: scaleVec(addVec(elbow, wrist), 0.5), size: sizes.forearm },
    { place: wrist, size: sizes.wrist },
    { place: addVec(wrist, scaleVec(hand, PALM_LENGTH)), size: sizes.palm },
    { place: addVec(wrist, scaleVec(hand, HAND_LENGTH)), size: sizes.fingers },
  ]

  return Math.max(
    outOfBars(armBars({ pose, side, build: body.build }), body).depth,
    ...balls.map((ball) => {
      return lengthVec(pushOut(ball, body))
    }),
  )
}

const PULL_STEP = 0.025
const MOST_PULLS = 14
const FRONT_METERS = 0.35

/**
 * The hand comes closer to the shoulder and away from the body, where an arm has room
 * to pass. A hand behind the back stays behind it.
 */
function pulledIn(params: ArmParams, share: number): BodyPose {
  const { pose, side, body } = params
  const isLeft = side === 'left'
  const end = isLeft ? 'l' : 'r'
  const { shoulder, wrist } = armPlaces(pose, side)

  const isBehind = dotVec(subVec(wrist, body.back), body.forward) < 0
  const way = isBehind ? -1 : 1
  const front = scaleVec(body.forward, share * FRONT_METERS * way)

  const { upper, lower } = solveLimb({
    root: shoulder,
    target: addVec(addVec(shoulder, scaleVec(subVec(wrist, shoulder), 1 - share)), front),
    upper: pose.limbs[`upperarm_${end}`],
    lower: pose.limbs[`lowerarm_${end}`],
    upperLength: UPPER_ARM,
    lowerLength: LOWER_ARM,
    bend: ELBOW_BACK,
  })

  return change(pose, { limbs: { [`upperarm_${end}`]: upper, [`lowerarm_${end}`]: lower } })
}

/** The arm laid around the body. It shortens only when a stretched one cannot pass. */
function reachedAround(params: ArmParams): BodyPose {
  const { side, body } = params
  let best = params.pose
  let least = Number.POSITIVE_INFINITY

  for (let pull = 0; pull <= MOST_PULLS && least > CLEAR; pull += 1) {
    const pulled = pulledIn(params, pull * PULL_STEP)
    const around = withFreeElbow({ pose: withFreeHand({ pose: pulled, side, body }), side, body })
    const depth = depthOf(around, params)

    if (depth < least) {
      least = depth
      best = around
    }
  }

  return best
}

/** Fine moves at the end, for the fingers above all. The best round wins. */
function settledArm(params: ArmParams): BodyPose {
  const { side, body } = params
  let { pose } = params
  let best = pose
  let least = depthOf(pose, params)

  for (let round = 0; round < ROUNDS && least > TOUCH; round += 1) {
    pose = freedOnce({ pose, side, body }) ?? pose

    const depth = depthOf(pose, params)

    if (depth < least) {
      least = depth
      best = pose
    }
  }

  return best
}

/**
 * Arms and hands rest on the body instead of going through it. An arm that touches
 * nothing comes back unchanged.
 */
export function restingArms(pose: BodyPose, build?: BodyBuild): BodyPose {
  return restedArms({ pose, build, moving: 'left' })
}

export interface RestedParams {
  pose: BodyPose
  build: BodyBuild | undefined

  /** The side that gives way when left and right meet. The other one stays. */
  moving: HandSide
}

const LEFT_LAST = ['right', 'left'] as const
const RIGHT_LAST = ['left', 'right'] as const

export function restedArms(params: RestedParams): BodyPose {
  const { pose, build, moving } = params
  const isLeftLast = moving === 'left'
  const sides = isLeftLast ? LEFT_LAST : RIGHT_LAST
  let next = pose

  for (const side of sides) {
    const body = bodyForArm({ pose: next, side, build, isLast: side === moving })

    if (freedOnce({ pose: next, side, body })) {
      next = settledArm({ pose: reachedAround({ pose: next, side, body }), side, body })
    }
  }

  return next
}

/** A hand this close starts to turn its palm to the body. */
const NEAR_METERS = 0.07

/** `outward` is the way from the body to the hand. */
interface BodySide {
  outward: Vec3

  /** 0 far away, 1 on the skin. */
  closeness: number
}

interface BodySideParams {
  pose: BodyPose
  side: HandSide
  build?: BodyBuild
}

/** The body as the palm of a hand meets it. */
export function bodySide(params: BodySideParams): BodySide {
  const { pose, side, build } = params
  const body = bodyOf(pose, build)
  const sizes = armSizes(body)
  const isLeft = side === 'left'
  const end = isLeft ? 'l' : 'r'
  const { wrist } = armPlaces(pose, side)
  const place = addVec(wrist, scaleVec(unitVec(pose.limbs[`hand_${end}`]), PALM_LENGTH))
  const push = pushOut({ place, size: sizes.palm + NEAR_METERS }, body)
  const depth = lengthVec(push)

  return { outward: unitVec(push), closeness: Math.min(1, depth / (NEAR_METERS * 0.9)) }
}

/** How deep an arm is in the body, in meters. For tests and tuning. */
export function armDepth(pose: BodyPose, build?: BodyBuild): number {
  const [left, right] = (['left', 'right'] as const).map((side) => {
    return depthOf(pose, { side, body: bodyForArm({ pose, side, build, isLast: true }) })
  }) as [number, number]

  return Math.max(left, right)
}
