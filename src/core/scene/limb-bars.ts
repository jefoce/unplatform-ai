import { type BodyBuild, grownBy } from './body-build'
import { armPlaces, legPlaces } from './body-places'
import type { BodyPose, HandSide } from './body-pose'
import type { Capsule } from './capsule'
import { addVec, scaleVec, unitVec } from './vector'

const HAND_LENGTH = 0.165

/** Limbs as round bars, a little thinner than the mannequin, because flesh gives way. */
export interface ArmBars {
  upper: Capsule
  lower: Capsule
  hand: Capsule
}

export interface LegBars {
  thigh: Capsule
  calf: Capsule
  foot: Capsule
}

interface BarsParams {
  pose: BodyPose
  side: HandSide
  build: BodyBuild | undefined
}

export function armBars(params: BarsParams): ArmBars {
  const { pose, side, build } = params
  const isLeft = side === 'left'
  const way = isLeft ? pose.limbs.hand_l : pose.limbs.hand_r
  const { shoulder, elbow, wrist } = armPlaces(pose, side)
  const tip = addVec(wrist, scaleVec(unitVec(way), HAND_LENGTH))
  const atElbow = 0.04 + grownBy(build, 'elbow')
  const atWrist = 0.026 + grownBy(build, 'wrist')
  const palm = 0.016 + grownBy(build, 'palm')

  return {
    upper: { from: shoulder, to: elbow, sizes: [0.046 + grownBy(build, 'shoulder'), atElbow] },
    lower: { from: elbow, to: wrist, sizes: [atElbow, atWrist] },
    hand: { from: wrist, to: tip, sizes: [palm, 0.01 + grownBy(build, 'fingers')] },
  }
}

export function legBars(params: BarsParams): LegBars {
  const { pose, side, build } = params
  const { hip, knee, ankle, toes } = legPlaces(pose, side)
  const atKnee = 0.052 + grownBy(build, 'knee')
  const atAnkle = 0.036 + grownBy(build, 'ankle')

  return {
    thigh: { from: hip, to: knee, sizes: [0.075 + grownBy(build, 'thighTop'), atKnee] },
    calf: { from: knee, to: ankle, sizes: [atKnee, atAnkle] },
    foot: { from: ankle, to: toes, sizes: [atAnkle, 0.028] },
  }
}
