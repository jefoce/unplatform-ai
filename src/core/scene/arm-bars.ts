import type { BodyBuild } from './body-build'
import type { BodyPose, HandSide } from './body-pose'
import { bodyOf, NOWHERE, type PosedBody, together } from './body-shape'
import type { Vec3 } from './camera-moves'
import { type Capsule, overlapOf } from './capsule'
import { type ArmBars, armBars, legBars } from './limb-bars'
import { scaleVec } from './vector'

interface ArmBodyParams {
  pose: BodyPose
  side: HandSide
  build: BodyBuild | undefined

  /** The other arm is already in its place. */
  isLast: boolean
}

/** The body as one arm meets it, with the other arm, the shins and the feet. */
export function bodyForArm(params: ArmBodyParams): PosedBody {
  const { pose, side, build, isLast } = params
  const isLeft = side === 'left'
  const other = isLeft ? 'right' : 'left'

  const bars = (['left', 'right'] as const).flatMap((leg): Capsule[] => {
    const { calf, foot } = legBars({ pose, side: leg, build })

    return [calf, foot]
  })

  if (isLast) {
    const { upper, lower, hand } = armBars({ pose, side: other, build })

    bars.push(upper, lower, hand)
  }

  return { ...bodyOf(pose, build), bars }
}

/** Where an elbow and a wrist have to go to take the arm out of other limbs. */
interface ArmPush {
  elbow: Vec3
  wrist: Vec3
  depth: number
}

/** An arm that is held close to its shoulder moves little there and a lot at the elbow. */
const LEAST_LEVER = 0.35

export function outOfBars(arm: ArmBars, body: PosedBody): ArmPush {
  const elbows: Vec3[] = []
  const wrists: Vec3[] = []
  let deepest = 0

  for (const bar of body.bars) {
    const [upper, lower, hand] = [arm.upper, arm.lower, arm.hand].map((own) => {
      const { depth, away, first } = overlapOf(own, bar)

      deepest = Math.max(deepest, depth)

      return { at: first, push: scaleVec(away, Math.max(0, depth)) }
    }) as [BarPush, BarPush, BarPush]

    // Both ends of the forearm share its push, so the touched place moves by all of it.
    const share = (1 - lower.at) ** 2 + lower.at ** 2

    elbows.push(
      scaleVec(upper.push, 1 / Math.max(LEAST_LEVER, upper.at)),
      scaleVec(lower.push, (1 - lower.at) / share),
    )

    wrists.push(scaleVec(lower.push, lower.at / share), hand.push)
  }

  if (deepest <= 0) {
    return { elbow: NOWHERE, wrist: NOWHERE, depth: 0 }
  }

  return { elbow: together(elbows), wrist: together(wrists), depth: deepest }
}

/** Way of a hand alone out of other limbs. */
export function handOutOfBars(hand: Capsule, body: PosedBody): Vec3 {
  return together(
    body.bars.map((bar) => {
      const { depth, away } = overlapOf(hand, bar)

      return scaleVec(away, Math.max(0, depth))
    }),
  )
}

interface BarPush {
  at: number
  push: Vec3
}
