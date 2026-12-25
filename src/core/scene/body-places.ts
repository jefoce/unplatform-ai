import type { BodyPose, HandSide, TrunkJoint } from './body-pose'
import type { Vec3 } from './camera-moves'
import { addVec, mirrorVec, scaleVec, subVec, unitVec } from './vector'

/** Places of the mannequin at rest, left side. A test compares them with the file. */
export const REST_PLACES = {
  pelvis: [0, 0.8739, 0.0132],
  spine_01: [0, 0.9533, -0.0254],
  spine_02: [0, 1.0196, -0.0099],
  spine_03: [0, 1.0948, -0.008],
  neck_01: [0, 1.4136, 0.0051],
  head: [0, 1.5146, 0.044],
  clavicle_l: [0.0228, 1.3425, 0.0221],
  upperarm_l: [0.17, 1.3201, 0.0193],
  thigh_l: [0.1015, 0.8656, 0.005],
} satisfies Record<string, Vec3>

export const UPPER_ARM = 0.242
export const LOWER_ARM = 0.2384
export const THIGH = 0.3947
export const CALF = 0.4073
const FOOT = 0.1316

/** One bone with everything it carries: `turn` works on vectors of the rest pose. */
interface Frame {
  place: Vec3
  turn: (vector: Vec3) => Vec3
}

const RADIANS = Math.PI / 180

/** Lean first, then bend, then turn. The same order as the rig. */
function turner([bend, turn, lean]: Vec3): (vector: Vec3) => Vec3 {
  const [a, b, c] = [bend * RADIANS, turn * RADIANS, lean * RADIANS]

  return ([x, y, z]) => {
    const [x1, y1] = [x * Math.cos(c) - y * Math.sin(c), x * Math.sin(c) + y * Math.cos(c)]
    const [y2, z2] = [y1 * Math.cos(a) - z * Math.sin(a), y1 * Math.sin(a) + z * Math.cos(a)]

    return [x1 * Math.cos(b) + z2 * Math.sin(b), y2, z2 * Math.cos(b) - x1 * Math.sin(b)]
  }
}

interface JointLink {
  joint: TrunkJoint
  rest: Vec3
}

function chain(pose: BodyPose, links: readonly JointLink[]): Frame {
  let frame: Frame = {
    place: REST_PLACES.pelvis,
    turn: (vector) => {
      return vector
    },
  }

  let previous: Vec3 = REST_PLACES.pelvis

  for (const { joint, rest } of links) {
    const above = frame
    const own = turner(pose.turns[joint] ?? [0, 0, 0])

    frame = {
      place: addVec(above.place, above.turn(subVec(rest, previous))),
      turn: (vector) => {
        return above.turn(own(vector))
      },
    }

    previous = rest
  }

  return frame
}

const BACK: readonly JointLink[] = [
  { joint: 'pelvis', rest: REST_PLACES.pelvis },
  { joint: 'spine_01', rest: REST_PLACES.spine_01 },
  { joint: 'spine_02', rest: REST_PLACES.spine_02 },
  { joint: 'spine_03', rest: REST_PLACES.spine_03 },
]

const WHOLE_TRUNK: readonly JointLink[] = [
  ...BACK,
  { joint: 'neck_01', rest: REST_PLACES.neck_01 },
  { joint: 'head', rest: REST_PLACES.head },
]

/** How far up the trunk each part hangs. */
const TRUNK_LINKS = { hips: 1, waist: 3, chest: 4, skull: 6 } as const

/** The head of a pose: turns places on the resting head into places of the character. */
export function onHead(pose: BodyPose): (place: Vec3) => Vec3 {
  const frame = chain(pose, WHOLE_TRUNK)

  return (place) => {
    return addVec(frame.place, frame.turn(subVec(place, REST_PLACES.head)))
  }
}

export function shoulderOf(pose: BodyPose, side: HandSide): Vec3 {
  const isLeft = side === 'left'

  const place = (rest: Vec3): Vec3 => {
    if (isLeft) {
      return rest
    }

    return mirrorVec(rest)
  }

  const joint = isLeft ? 'clavicle_l' : 'clavicle_r'
  const clavicle = place(REST_PLACES.clavicle_l)
  const frame = chain(pose, [...BACK, { joint, rest: clavicle }])

  return addVec(frame.place, frame.turn(subVec(place(REST_PLACES.upperarm_l), clavicle)))
}

/** Hip joint of one leg. */
export function hipOf(pose: BodyPose, side: HandSide): Vec3 {
  const isLeft = side === 'left'
  const right = mirrorVec(REST_PLACES.thigh_l)
  const rest = isLeft ? REST_PLACES.thigh_l : right
  const frame = chain(pose, BACK.slice(0, 1))

  return addVec(frame.place, frame.turn(subVec(rest, REST_PLACES.pelvis)))
}

/** Parts of the trunk that skin rests on. */
export type TrunkPart = keyof typeof TRUNK_LINKS

/** Turns places on the resting trunk into places of the pose, one part at a time. */
export function trunkPart(pose: BodyPose, part: TrunkPart): (rest: Vec3) => Vec3 {
  const links = WHOLE_TRUNK.slice(0, TRUNK_LINKS[part])
  const frame = chain(pose, links)
  const origin = links.at(-1)?.rest ?? REST_PLACES.pelvis

  return (rest) => {
    return addVec(frame.place, frame.turn(subVec(rest, origin)))
  }
}

interface LegPlaces {
  hip: Vec3
  knee: Vec3
  ankle: Vec3
  toes: Vec3
}

export function legPlaces(pose: BodyPose, side: HandSide): LegPlaces {
  const isLeft = side === 'left'
  const end = isLeft ? 'l' : 'r'
  const hip = hipOf(pose, side)
  const knee = addVec(hip, scaleVec(unitVec(pose.limbs[`thigh_${end}`]), THIGH))
  const ankle = addVec(knee, scaleVec(unitVec(pose.limbs[`calf_${end}`]), CALF))
  const toes = addVec(ankle, scaleVec(unitVec(pose.limbs[`foot_${end}`]), FOOT))

  return { hip, knee, ankle, toes }
}

function middle(from: Vec3, to: Vec3): Vec3 {
  return scaleVec(addVec(from, to), 0.5)
}

type Weight = [share: number, place: Vec3]

interface ArmPlaces {
  shoulder: Vec3
  elbow: Vec3
  wrist: Vec3
}

export function armPlaces(pose: BodyPose, side: HandSide): ArmPlaces {
  const isLeft = side === 'left'
  const end = isLeft ? 'l' : 'r'
  const shoulder = shoulderOf(pose, side)
  const elbow = addVec(shoulder, scaleVec(unitVec(pose.limbs[`upperarm_${end}`]), UPPER_ARM))
  const wrist = addVec(elbow, scaleVec(unitVec(pose.limbs[`lowerarm_${end}`]), LOWER_ARM))

  return { shoulder, elbow, wrist }
}

function sideWeights(pose: BodyPose, side: HandSide): Weight[] {
  const { hip, knee, ankle, toes } = legPlaces(pose, side)
  const { shoulder, elbow, wrist } = armPlaces(pose, side)

  return [
    [0.1, middle(hip, knee)],
    [0.047, middle(knee, ankle)],
    [0.014, middle(ankle, toes)],
    [0.028, middle(shoulder, elbow)],
    [0.022, middle(elbow, wrist)],
  ]
}

/** Center of mass, with the usual share of the weight for every part of a body. */
export function massCenter(pose: BodyPose): Vec3 {
  const chest = chain(pose, BACK).place
  const headPlace = onHead(pose)(REST_PLACES.head)

  const weights: Weight[] = [
    [0.22, REST_PLACES.pelvis],
    [0.277, chest],
    [0.081, headPlace],
    ...sideWeights(pose, 'left'),
    ...sideWeights(pose, 'right'),
  ]

  const total = weights.reduce((sum, [share]) => {
    return sum + share
  }, 0)

  const sum = weights.reduce<Vec3>(
    (moved, [share, place]) => {
      return addVec(moved, scaleVec(place, share))
    },
    [0, 0, 0],
  )

  return scaleVec(sum, 1 / total)
}
