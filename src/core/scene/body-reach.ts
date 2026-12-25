import { type BodyBuild, grownBy } from './body-build'
import { armPlaces, legPlaces } from './body-places'
import type { BodyPose, HandSide } from './body-pose'
import { bodyOf } from './body-shape'
import type { Vec3 } from './camera-moves'
import { addVec, crossVec, dotVec, lengthVec, scaleVec, unitVec } from './vector'

/** Flesh around the joints that can touch the floor, in meters. */
const FLESH = {
  shoulder: 0.06,
  elbow: 0.045,
  wrist: 0.035,
  fingers: 0.012,
  hip: 0.09,
  knee: 0.055,
  ankle: 0.07,
  ball: 0.01,
  toes: 0.012,
} as const

/** From the wrist to the end of the longest finger, open and in a fist. */
const OPEN_HAND = 0.185
const FIST = 0.1

/** From the ball of the foot to the end of the toes. */
const TOES = 0.066

/** Way from the ankle to the ball of a flat foot. */
const FLAT_FOOT: Vec3 = unitVec([0.0054, -0.0602, 0.1027])

/** A foot on its toes stands on a thicker part of the ball. */
const STEEP_BALL = 0.045

const DOWN: Vec3 = [0, -1, 0]

/** Way of the toes while they are straight: ahead of a foot that is turned the shortest way. */
function toesAhead(foot: Vec3): Vec3 {
  const way = unitVec(foot)
  const axis = crossVec(FLAT_FOOT, way)
  const cos = dotVec(FLAT_FOOT, way)
  const ahead: Vec3 = [0, 0, 1]

  if (cos < -0.999) {
    return [0, 0, -1]
  }

  return addVec(
    addVec(scaleVec(ahead, cos), crossVec(axis, ahead)),
    scaleVec(axis, dotVec(axis, ahead) / (1 + cos)),
  )
}

interface SideParams {
  pose: BodyPose
  side: HandSide
  build: BodyBuild | undefined
}

type Touch = [place: Vec3, flesh: number]

function sideTouches(params: SideParams): Touch[] {
  const { pose, side, build } = params
  const isLeft = side === 'left'
  const end = isLeft ? 'l' : 'r'
  const { shoulder, elbow, wrist } = armPlaces(pose, side)
  const { hip, knee, ankle, toes } = legPlaces(pose, side)
  const curl = Math.min(...pose.hands[side].slice(1))
  const length = OPEN_HAND + (FIST - OPEN_HAND) * curl
  const fingers = addVec(wrist, scaleVec(unitVec(pose.limbs[`hand_${end}`]), length))

  const steep = Math.max(0, FLAT_FOOT[1] - unitVec(pose.limbs[`foot_${end}`])[1])

  return [
    [shoulder, FLESH.shoulder + grownBy(build, 'shoulder')],
    [elbow, FLESH.elbow + grownBy(build, 'elbow')],
    [wrist, FLESH.wrist + grownBy(build, 'wrist')],
    [fingers, FLESH.fingers + grownBy(build, 'fingers')],
    [hip, FLESH.hip + grownBy(build, 'thighTop')],
    [knee, FLESH.knee + grownBy(build, 'knee')],
    [ankle, FLESH.ankle + grownBy(build, 'ankle')],
    [toes, FLESH.ball + STEEP_BALL * steep],
  ]
}

type Reach = (way: Vec3) => number

/** How far a body reaches along a direction, from the origin of the pose. Toes are left out. */
function trunkAndLimbs(pose: BodyPose, build: BodyBuild | undefined): Reach {
  const { solids } = bodyOf(pose, build)

  const touches = [
    ...sideTouches({ pose, side: 'left', build }),
    ...sideTouches({ pose, side: 'right', build }),
  ]

  return (way) => {
    const size = lengthVec(way)

    const round = solids.map(({ center, axes, radius }) => {
      const [a, b, c] = axes

      return (
        dotVec(center, way) +
        Math.hypot(
          dotVec(a, way) * radius[0],
          dotVec(b, way) * radius[1],
          dotVec(c, way) * radius[2],
        )
      )
    })

    const flesh = touches.map(([place, gap]) => {
      return dotVec(place, way) + gap * size
    })

    return Math.max(...round, ...flesh)
  }
}

/** How far to raise a figure so its lowest part touches the floor. Toes bend instead. */
export function floorRaise(pose: BodyPose, build?: BodyBuild): number {
  return trunkAndLimbs(pose, build)(DOWN)
}

interface BodyReachParams {
  pose: BodyPose
  way: Vec3
  build: BodyBuild | undefined
}

/** How far a figure that stands on its floor reaches along a direction. */
export function bodyReach(params: BodyReachParams): number {
  const { pose, way, build } = params
  const reach = trunkAndLimbs(pose, build)
  const raise = reach(DOWN)

  const toes = (['left', 'right'] as const).map((side) => {
    const isLeft = side === 'left'
    const foot = isLeft ? pose.limbs.foot_l : pose.limbs.foot_r
    const [x, y, z] = addVec(legPlaces(pose, side).toes, scaleVec(toesAhead(foot), TOES))
    const tip: Vec3 = [x, Math.max(y, FLESH.toes - raise - pose.lift), z]

    return dotVec(tip, way) + FLESH.toes * lengthVec(way)
  })

  return Math.max(reach(way), ...toes) + (raise + pose.lift) * way[1]
}
