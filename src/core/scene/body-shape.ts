import { isNil } from 'lodash-es'

import { type BodyBuild, grownBy } from './body-build'
import { legPlaces, type TrunkPart, trunkPart } from './body-places'
import type { BodyPose } from './body-pose'
import type { BuildPlace } from './build-growth'
import type { Vec3 } from './camera-moves'
import type { Capsule } from './capsule'
import { addVec, dotVec, lengthVec, scaleVec, subVec, unitVec } from './vector'

interface RoundShape {
  center: Vec3
  radius: Vec3
}

/** A round part of the body, measured on the mannequin at rest. */
interface TrunkShape {
  part: TrunkPart
  center: Vec3
  radius: Vec3

  /** Where a build makes it thicker: to the sides, in front and at the back. */
  grows?: readonly [side: BuildPlace, front: BuildPlace, back: BuildPlace]
}

/** The soft face is left out: fingers may press cheeks and pull lips. */
const TRUNK_SHAPES: readonly TrunkShape[] = [
  {
    part: 'hips',
    center: [0, 0.89, 0.02],
    radius: [0.16, 0.14, 0.112],
    grows: ['hipsSide', 'hipsFront', 'hipsBack'],
  },
  {
    part: 'waist',
    center: [0, 1.04, 0.048],
    radius: [0.132, 0.17, 0.096],
    grows: ['waistSide', 'waistFront', 'waistBack'],
  },
  {
    part: 'chest',
    center: [0, 1.22, 0.036],
    radius: [0.16, 0.17, 0.11],
    grows: ['chestSide', 'chestFront', 'chestBack'],
  },
  { part: 'chest', center: [0, 1.455, 0.018], radius: [0.05, 0.07, 0.052] },
  { part: 'skull', center: [0, 1.6, 0.045], radius: [0.076, 0.08, 0.092] },
]

const THIGH_AT_HIP = 0.09
const THIGH_AT_KNEE = 0.066

/** A shape of the body in the place it has in a pose. */
interface Solid {
  center: Vec3

  /** Directions of its three axes. */
  axes: readonly [Vec3, Vec3, Vec3]
  radius: Vec3
}

interface Bone {
  from: Vec3
  to: Vec3
}

export interface PosedBody {
  solids: readonly Solid[]
  thighs: readonly Bone[]

  /** Radius of a thigh at the hip and at the knee. */
  thighSizes: readonly [number, number]

  /** What else one arm can run into: the other arm, both shins and feet. */
  bars: readonly Capsule[]

  /** Shape of the person, for the size of the arms. */
  build: BodyBuild | undefined

  /** A place in the middle of the waist, and the way the waist faces. */
  back: Vec3
  forward: Vec3
}

/** Hands behind this line are behind the back. */
const MIDDLE: Vec3 = [0, 1.04, 0.01]

/** A belly grows more to the front than to the back, so its middle moves too. */
function grownShape(shape: TrunkShape, build: BodyBuild | undefined): RoundShape {
  const { center, radius, grows } = shape

  if (isNil(grows) || isNil(build)) {
    return shape
  }

  const [side, front, back] = [
    grownBy(build, grows[0]),
    grownBy(build, grows[1]),
    grownBy(build, grows[2]),
  ]

  return {
    center: [center[0], center[1], center[2] + (front - back) / 2],
    radius: [radius[0] + side, radius[1], radius[2] + (front + back) / 2],
  }
}

export function bodyOf(pose: BodyPose, build?: BodyBuild): PosedBody {
  const solids = TRUNK_SHAPES.map((shape): Solid => {
    const { part } = shape
    const { center, radius } = grownShape(shape, build)
    const place = trunkPart(pose, part)
    const middle = place(center)

    const axis = (step: Vec3): Vec3 => {
      return subVec(place(addVec(center, step)), middle)
    }

    return { center: middle, radius, axes: [axis([1, 0, 0]), axis([0, 1, 0]), axis([0, 0, 1])] }
  })

  const thighs = (['left', 'right'] as const).map((side): Bone => {
    const { hip, knee } = legPlaces(pose, side)

    return { from: hip, to: knee }
  })

  const waist = trunkPart(pose, 'waist')
  const back = waist(MIDDLE)

  const thighSizes = [
    THIGH_AT_HIP + grownBy(build, 'thighTop'),
    THIGH_AT_KNEE + grownBy(build, 'knee'),
  ] as const

  return {
    solids,
    thighs,
    thighSizes,
    bars: [],
    build,
    back,
    forward: subVec(waist(addVec(MIDDLE, [0, 0, 1])), back),
  }
}

export const NOWHERE: Vec3 = [0, 0, 0]

/** Shortest way out of a round shape for a ball. Nothing when the ball is outside. */
function outOfSolid(ball: Ball, solid: Solid): Vec3 {
  const { center, axes, radius } = solid
  const start = subVec(ball.place, center)

  const first: Vec3 = [dotVec(start, axes[0]), dotVec(start, axes[1]), dotVec(start, axes[2])]
  const [a, b, c] = [radius[0] + ball.size, radius[1] + ball.size, radius[2] + ball.size]
  let at = first

  // A few steps along the slope reach the surface of an oval well enough.
  for (let step = 0; step < 4; step += 1) {
    const slope: Vec3 = [at[0] / (a * a), at[1] / (b * b), at[2] / (c * c)]
    const inside = 1 - dotVec(at, slope)

    if (inside <= 0.0005) {
      break
    }

    // The middle has no nearest side, so it leaves to the front.
    const way = addVec(slope, [0, 0, Math.max(0, 1 - lengthVec(slope))])
    const size = inside / (2 * dotVec(way, way))

    at = addVec(at, scaleVec(way, Math.min(size, 0.08 / lengthVec(way))))
  }

  const [x, y, z] = subVec(at, first)

  return addVec(addVec(scaleVec(axes[0], x), scaleVec(axes[1], y)), scaleVec(axes[2], z))
}

interface Thigh {
  bone: Bone
  sizes: readonly [number, number]
}

function outOfThigh(ball: Ball, thigh: Thigh): Vec3 {
  const { bone, sizes } = thigh
  const line = subVec(bone.to, bone.from)
  const along = dotVec(subVec(ball.place, bone.from), line) / dotVec(line, line)
  const share = Math.min(1, Math.max(0, along))
  const way = subVec(ball.place, addVec(bone.from, scaleVec(line, share)))
  const size = sizes[0] + (sizes[1] - sizes[0]) * share + ball.size
  const distance = lengthVec(way)

  if (distance >= size) {
    return NOWHERE
  }

  return scaleVec(unitVec(way), size - distance)
}

/** One place of the arm with the flesh around it. */
export interface Ball {
  place: Vec3
  size: number
}

/** Several pushes as one. The strongest counts most, and none of them switches on with a jump. */
export function together(pushes: readonly Vec3[]): Vec3 {
  let sum = NOWHERE
  let total = 0

  for (const push of pushes) {
    const strength = lengthVec(push)

    sum = addVec(sum, scaleVec(push, strength))
    total += strength
  }

  if (total < 1e-6) {
    return NOWHERE
  }

  return scaleVec(sum, 1 / total)
}

export function pushOut(ball: Ball, body: PosedBody): Vec3 {
  return together([
    ...body.solids.map((solid) => {
      return outOfSolid(ball, solid)
    }),
    ...body.thighs.map((thigh) => {
      return outOfThigh(ball, { bone: thigh, sizes: body.thighSizes })
    }),
  ])
}
