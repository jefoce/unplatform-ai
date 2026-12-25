import { isNil } from 'lodash-es'

import type { BodyBuild } from './body-build'
import { CALF, hipOf, legPlaces, THIGH } from './body-places'
import type { BodyPose, HandSide } from './body-pose'
import { type Ball, bodyOf, NOWHERE, type PosedBody, pushOut, together } from './body-shape'
import type { Vec3 } from './camera-moves'
import { type Capsule, overlapOf } from './capsule'
import { type LegBars, legBars } from './limb-bars'
import { solveLimb } from './limb-solver'
import { change } from './pose-builder'
import { addVec, lengthVec, scaleVec, subVec, unitVec } from './vector'

const TOUCH = 0.0008
const ROUNDS = 24

/** Where knees go when a leg is straight. */
const KNEE_FRONT: Vec3 = [0, 0, 1]

/** Next to the hip both thighs always touch. That is one body, not two limbs. */
const FREE_THIGH = 0.4

/** Feet at the same height share the way. A lifted one goes around the one that stands. */
const EVEN_HEIGHT = 0.03

interface LegPush {
  knee: Vec3[]
  ankle: Vec3[]
}

type Legs = Record<HandSide, LegBars>

function legsOf(pose: BodyPose, build: BodyBuild | undefined): Legs {
  const bars = (side: HandSide): LegBars => {
    const { thigh, calf, foot } = legBars({ pose, side, build })
    const from = addVec(thigh.from, scaleVec(subVec(thigh.to, thigh.from), FREE_THIGH))

    return { thigh: { ...thigh, from }, calf, foot }
  }

  return { left: bars('left'), right: bars('right') }
}

interface BarPush {
  name: keyof LegBars

  /** Where along the bar, 0 to 1. */
  at: number
  push: Vec3
}

function addPush(leg: LegPush, touch: BarPush): void {
  const { name, at, push } = touch

  if (name === 'thigh') {
    leg.knee.push(scaleVec(push, 1 / (FREE_THIGH + (1 - FREE_THIGH) * at)))

    return
  }

  if (name === 'foot') {
    leg.ankle.push(push)

    return
  }

  const share = (1 - at) ** 2 + at ** 2

  leg.knee.push(scaleVec(push, (1 - at) / share))
  leg.ankle.push(scaleVec(push, at / share))
}

const NAMES = ['thigh', 'calf', 'foot'] as const

interface LegsPush {
  left: LegPush
  right: LegPush
  depth: number
}

/** Pushes between both legs. `leftShare` is how much of the way the left one goes. */
function apart(legs: Legs, leftShare: number): LegsPush {
  const left: LegPush = { knee: [], ankle: [] }
  const right: LegPush = { knee: [], ankle: [] }
  let deepest = 0

  for (const first of NAMES) {
    for (const second of NAMES) {
      const touch = overlapOf(legs.left[first], legs.right[second])

      if (touch.depth <= 0) {
        continue
      }

      const way = scaleVec(touch.away, touch.depth)

      deepest = Math.max(deepest, touch.depth)
      addPush(left, { name: first, at: touch.first, push: scaleVec(way, leftShare) })
      addPush(right, { name: second, at: touch.second, push: scaleVec(way, leftShare - 1) })
    }
  }

  return { left, right, depth: deepest }
}

/** Places along a leg that can go into the belly or the chest. The thigh folds at the hip. */
const TRUNK_TOUCHES = [
  ['thigh', 1],
  ['calf', 0.5],
  ['calf', 1],
  ['foot', 1],
] as const

function ballOn(bar: Capsule, at: number): Ball {
  return {
    place: addVec(bar.from, scaleVec(subVec(bar.to, bar.from), at)),
    size: bar.sizes[0] + (bar.sizes[1] - bar.sizes[0]) * at,
  }
}

interface TrunkParams {
  leg: LegBars
  trunk: PosedBody

  /** Takes the way out. */
  push: LegPush
}

/** Adds the way out of the trunk. Returns how deep the leg is in it. */
function outOfTrunk(params: TrunkParams): number {
  const { leg, trunk, push } = params
  let deepest = 0

  for (const [name, at] of TRUNK_TOUCHES) {
    const way = pushOut(ballOn(leg[name], at), trunk)
    const depth = lengthVec(way)

    if (depth > 0) {
      deepest = Math.max(deepest, depth)
      addPush(push, { name, at, push: way })
    }
  }

  return deepest
}

interface MoveLegParams {
  pose: BodyPose
  side: HandSide
  push: LegPush
}

function movedLeg(params: MoveLegParams): BodyPose {
  const { pose, side, push } = params
  const [knee, ankle] = [together(push.knee), together(push.ankle)]

  if (knee === NOWHERE && ankle === NOWHERE) {
    return pose
  }

  const isLeft = side === 'left'
  const end = isLeft ? 'l' : 'r'
  const places = legPlaces(pose, side)
  const root = hipOf(pose, side)
  const kneeTo = addVec(places.knee, knee)

  // A shin that is pushed at the knee goes along, so its foot does not have to turn back.
  const target = addVec(places.ankle, ankle)

  const { upper, lower } = solveLimb({
    root,
    target,
    upper: subVec(kneeTo, root),
    lower: subVec(target, kneeTo),
    upperLength: THIGH,
    lowerLength: CALF,
    bend: KNEE_FRONT,
  })

  return change(pose, { limbs: { [`thigh_${end}`]: upper, [`calf_${end}`]: lower } })
}

interface FreeLegsParams {
  pose: BodyPose
  build: BodyBuild | undefined

  /** The leg in the hand of the user gives way alone. */
  moving?: HandSide
}

function shareOfLeft(params: FreeLegsParams): number {
  const { pose, moving } = params

  if (!isNil(moving)) {
    return Number(moving === 'left')
  }

  const [left, right] = [legPlaces(pose, 'left').ankle[1], legPlaces(pose, 'right').ankle[1]]
  const floor = Math.min(left, right)

  return (left - floor + EVEN_HEIGHT) / (left - floor + (right - floor) + 2 * EVEN_HEIGHT)
}

interface Settled {
  pose: BodyPose
  depth: number
}

interface SettleParams extends FreeLegsParams {
  trunk: PosedBody
  leftShare: number
}

/** Small moves out of everything a leg touches. The best round wins. */
function settledLegs(params: SettleParams): Settled {
  const { build, trunk, leftShare } = params
  let { pose } = params
  let best: Settled = { pose, depth: Number.POSITIVE_INFINITY }

  for (let round = 0; round <= ROUNDS && best.depth > TOUCH; round += 1) {
    const legs = legsOf(pose, build)
    const { left, right, depth } = apart(legs, leftShare)

    const deepest = Math.max(
      depth,
      outOfTrunk({ leg: legs.left, trunk, push: left }),
      outOfTrunk({ leg: legs.right, trunk, push: right }),
    )

    if (deepest < best.depth) {
      best = { pose, depth: deepest }
    }

    pose = movedLeg({ pose, side: 'left', push: left })
    pose = movedLeg({ pose, side: 'right', push: right })
  }

  return best
}

const CLEAR = 0.004
const SPREAD_STEP = 0.06
const MOST_SPREADS = 6

/** Both legs moved apart along the line through the hips. */
function spreadLegs(params: SettleParams, meters: number): BodyPose {
  const { pose, leftShare } = params
  const [left, right] = [hipOf(pose, 'left'), hipOf(pose, 'right')]
  const line = unitVec(subVec(left, right))
  const byLeft = scaleVec(line, meters * leftShare)
  const byRight = scaleVec(line, meters * (leftShare - 1))

  return movedLeg({
    pose: movedLeg({ pose, side: 'left', push: { knee: [byLeft], ankle: [byLeft] } }),
    side: 'right',
    push: { knee: [byRight], ankle: [byRight] },
  })
}

/** Legs that go around each other and stay out of the belly. A free pose comes back unchanged. */
export function freeLegs(params: FreeLegsParams): BodyPose {
  const trunk: PosedBody = { ...bodyOf(params.pose, params.build), thighs: [] }
  const settle = { ...params, trunk, leftShare: shareOfLeft(params) }
  let best = settledLegs(settle)

  // Tangled legs open a little first, only as far as they need.
  for (let step = 1; step <= MOST_SPREADS && best.depth > CLEAR; step += 1) {
    const next = settledLegs({ ...settle, pose: spreadLegs(settle, step * SPREAD_STEP) })

    if (next.depth < best.depth) {
      best = next
    }
  }

  return best.pose
}

/** How deep the legs are in each other or in the trunk, in meters. For tests and tuning. */
export function legDepth(pose: BodyPose, build?: BodyBuild): number {
  const trunk: PosedBody = { ...bodyOf(pose, build), thighs: [] }
  const legs = legsOf(pose, build)
  const unused = { knee: [], ankle: [] }

  return Math.max(
    apart(legs, 0.5).depth,
    outOfTrunk({ leg: legs.left, trunk, push: unused }),
    outOfTrunk({ leg: legs.right, trunk, push: unused }),
  )
}
