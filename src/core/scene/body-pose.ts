import { mapValues, pickBy } from 'lodash-es'
import { z } from 'zod'

import { type Vec3, Vec3Schema } from './camera-moves'
import { mirrorVec } from './vector'

/** Limbs a pose aims, parents first. The names match the bones of the mannequin. */
export const POSE_LIMBS = [
  'upperarm_l',
  'lowerarm_l',
  'hand_l',
  'upperarm_r',
  'lowerarm_r',
  'hand_r',
  'thigh_l',
  'calf_l',
  'foot_l',
  'thigh_r',
  'calf_r',
  'foot_r',
] as const

export type PoseLimb = (typeof POSE_LIMBS)[number]

/** Joints of the trunk. A pose turns them instead of aiming them. */
export const TRUNK_JOINTS = [
  'pelvis',
  'spine_01',
  'spine_02',
  'spine_03',
  'neck_01',
  'head',
  'clavicle_l',
  'clavicle_r',
] as const

export type TrunkJoint = (typeof TRUNK_JOINTS)[number]

export type PoseJoint = PoseLimb | TrunkJoint

const DirectionSchema = Vec3Schema.refine((direction) => {
  return Math.hypot(...direction) > 0.001
}, 'Direction has no length')

/**
 * Direction each limb points, in character space: +X is the character's left,
 * +Z its front. Directions fit every humanoid, however its bones are oriented.
 */
const PoseLimbsSchema = z.record(z.enum(POSE_LIMBS), DirectionSchema)

export type PoseLimbs = z.infer<typeof PoseLimbsSchema>

/** Turn in degrees: X bends forward, Y turns left, Z leans to the right. */
const PoseTurnsSchema = z.partialRecord(z.enum(TRUNK_JOINTS), Vec3Schema)

export type PoseTurns = z.infer<typeof PoseTurnsSchema>

/** Degrees a limb turns around itself. */
const PoseTwistsSchema = z.partialRecord(z.enum(POSE_LIMBS), z.number())

export type PoseTwists = z.infer<typeof PoseTwistsSchema>

const CurlSchema = z.number().min(-0.5).max(1)

/** Thumb to little finger. 0 is relaxed, 1 a fist, below 0 stretched flat. */
const FingersSchema = z.tuple([CurlSchema, CurlSchema, CurlSchema, CurlSchema, CurlSchema])

export type Fingers = z.infer<typeof FingersSchema>

const HandsSchema = z.object({ left: FingersSchema, right: FingersSchema })

export type HandSide = keyof z.infer<typeof HandsSchema>

export const BodyPoseSchema = z.object({
  limbs: PoseLimbsSchema,
  twists: PoseTwistsSchema,
  turns: PoseTurnsSchema,
  hands: HandsSchema,

  /** Meters above the floor. At 0 the lowest part of the body stands on it. */
  lift: z.number().min(0).max(5),
})

export type BodyPose = z.infer<typeof BodyPoseSchema>

export function isPoseLimb(joint: PoseJoint): joint is PoseLimb {
  return (POSE_LIMBS as readonly string[]).includes(joint)
}

/** Side a joint or bone belongs to. The few in the middle count as left. */
export function sideOf(name: string): HandSide {
  if (name.endsWith('_r')) {
    return 'right'
  }

  return 'left'
}

function otherSide<T extends string>(name: T): T {
  if (name.endsWith('_l')) {
    return `${name.slice(0, -2)}_r` as T
  }

  if (name.endsWith('_r')) {
    return `${name.slice(0, -2)}_l` as T
  }

  return name
}

/** The same pose seen in a mirror. */
export function mirrorPose(pose: BodyPose): BodyPose {
  const twists: PoseTwists = {}
  const turns: PoseTurns = {}

  for (const limb of POSE_LIMBS) {
    twists[limb] = 0 - (pose.twists[otherSide(limb)] ?? 0)
  }

  for (const joint of TRUNK_JOINTS) {
    const [bend, turn, lean] = pose.turns[otherSide(joint)] ?? [0, 0, 0]

    turns[joint] = [bend, 0 - turn, 0 - lean]
  }

  return {
    ...pose,
    limbs: mapValues(pose.limbs, (_direction, limb) => {
      return mirrorVec(pose.limbs[otherSide(limb as PoseLimb)])
    }),
    twists: pickBy(twists),
    turns: pickBy(turns, (turn) => {
      return turn?.some(Boolean)
    }),
    hands: { left: pose.hands.right, right: pose.hands.left },
  }
}

/** Arms follow the chest and legs follow the hips when the user turns those. */
export function limbsBelow(joint: PoseJoint): PoseLimb[] {
  if (joint === 'pelvis') {
    return [...POSE_LIMBS]
  }

  if (joint.startsWith('spine')) {
    return POSE_LIMBS.filter((limb) => {
      return /arm|hand/.test(limb)
    })
  }

  const side = joint.slice(-2)

  const chain = [`clavicle${side}`, `upperarm${side}`, `lowerarm${side}`, `hand${side}`] as string[]

  const leg = [`thigh${side}`, `calf${side}`, `foot${side}`] as string[]
  const isArm = chain.includes(joint)
  const line = isArm ? chain : leg
  const index = line.indexOf(joint)

  if (index === -1) {
    return []
  }

  return POSE_LIMBS.filter((limb) => {
    return line.indexOf(limb) > index
  })
}

const LIMB_NUMBERS = POSE_LIMBS.length * 3

/** A pose as plain numbers, so every part moves on the same smooth curve. */
export function poseNumbers(pose: BodyPose): number[] {
  return [
    ...POSE_LIMBS.flatMap((limb) => {
      return pose.limbs[limb]
    }),
    ...POSE_LIMBS.map((limb) => {
      return pose.twists[limb] ?? 0
    }),
    ...TRUNK_JOINTS.flatMap((joint) => {
      return pose.turns[joint] ?? [0, 0, 0]
    }),
    ...pose.hands.left,
    ...pose.hands.right,
    pose.lift,
  ]
}

export function poseFromNumbers(numbers: readonly number[]): BodyPose {
  const at = (index: number): number => {
    return numbers[index] ?? 0
  }

  const vecAt = (index: number): Vec3 => {
    return [at(index), at(index + 1), at(index + 2)]
  }

  const fingersAt = (index: number): Fingers => {
    return [at(index), at(index + 1), at(index + 2), at(index + 3), at(index + 4)]
  }

  const twistStart = LIMB_NUMBERS
  const turnStart = twistStart + POSE_LIMBS.length
  const handStart = turnStart + TRUNK_JOINTS.length * 3

  const limbs = Object.fromEntries(
    POSE_LIMBS.map((limb, index) => {
      return [limb, vecAt(index * 3)]
    }),
  ) as PoseLimbs

  const twists = Object.fromEntries(
    POSE_LIMBS.map((limb, index) => {
      return [limb, at(twistStart + index)]
    }),
  )

  const turns = Object.fromEntries(
    TRUNK_JOINTS.map((joint, index) => {
      return [joint, vecAt(turnStart + index * 3)]
    }),
  )

  return {
    limbs,
    twists,
    turns,
    hands: { left: fingersAt(handStart), right: fingersAt(handStart + 5) },
    lift: at(handStart + 10),
  }
}
