import { isNil } from 'lodash-es'
import { Euler, MathUtils, Quaternion, Vector3 } from 'three'

import {
  type BodyPose,
  isPoseLimb,
  limbsBelow,
  type PoseJoint,
  type PoseLimb,
  type PoseLimbs,
} from '@/core/scene/body-pose'
import type { Vec3 } from '@/core/scene/camera-moves'
import { solveLimb } from '@/core/scene/limb-solver'
import { subVec, unitVec } from '@/core/scene/vector'

import type { Rig } from './rig'

export function vecOf(source: Vector3): Vec3 {
  return [source.x, source.y, source.z]
}

interface RotateJointParams {
  pose: BodyPose
  joint: PoseJoint

  /** Extra turn in character space. */
  delta: Quaternion

  /** Rig that was solved with this same pose. */
  rig: Rig
}

function turnedBy(limbs: PoseLimbs, delta: Quaternion): (names: PoseLimb[]) => PoseLimbs {
  return (names) => {
    const next = { ...limbs }

    for (const name of names) {
      next[name] = vecOf(new Vector3(...limbs[name]).applyQuaternion(delta))
    }

    return next
  }
}

function signedAngle(turn: Quaternion, axis: Vector3): number {
  const angle = 2 * Math.atan2(new Vector3(turn.x, turn.y, turn.z).dot(axis), turn.w)

  return MathUtils.euclideanModulo(MathUtils.radToDeg(angle) + 180, 360) - 180
}

/** Turns one joint. Everything attached to it goes along. */
export function rotateJoint(params: RotateJointParams): BodyPose {
  const { pose, joint, delta, rig } = params
  const limbs = turnedBy(pose.limbs, delta)(limbsBelow(joint))

  if (!isPoseLimb(joint)) {
    const frame = rig.frameOf(joint)

    const local = frame.clone().invert().multiply(delta).multiply(rig.turned(joint)).normalize()

    const { x, y, z } = new Euler().setFromQuaternion(local, 'YXZ')

    const turn: Vec3 = [MathUtils.radToDeg(x), MathUtils.radToDeg(y), MathUtils.radToDeg(z)]

    return { ...pose, limbs, turns: { ...pose.turns, [joint]: turn } }
  }

  const direction = new Vector3(...pose.limbs[joint]).normalize().applyQuaternion(delta)
  const after = delta.clone().multiply(rig.limbTurn(joint))
  const plain = rig.aimedTurn(joint, vecOf(direction))
  const twist = signedAngle(after.multiply(plain.invert()), direction)

  return {
    ...pose,
    limbs: { ...limbs, [joint]: vecOf(direction) },
    twists: { ...pose.twists, [joint]: twist },
  }
}

/** Joints a drag moves: the parent it swings around, and the bones in between. */
const DRAG_CHAINS: Partial<Record<string, readonly [PoseLimb, PoseLimb?]>> = {
  lowerarm_l: ['upperarm_l'],
  lowerarm_r: ['upperarm_r'],
  hand_l: ['upperarm_l', 'lowerarm_l'],
  hand_r: ['upperarm_r', 'lowerarm_r'],
  middle_01_l: ['hand_l'],
  middle_01_r: ['hand_r'],
  calf_l: ['thigh_l'],
  calf_r: ['thigh_r'],
  foot_l: ['thigh_l', 'calf_l'],
  foot_r: ['thigh_r', 'calf_r'],
  ball_l: ['foot_l'],
  ball_r: ['foot_r'],
}

const ELBOW_BACK: Vec3 = [0, -0.4, -1]
const KNEE_FRONT: Vec3 = [0, 0.2, 1]

export function canDrag(bone: string): boolean {
  return bone in DRAG_CHAINS
}

interface DragJointParams {
  pose: BodyPose
  bone: string

  /** Where the joint should go, in character space. */
  target: Vector3
  rig: Rig
}

/** Moves a joint to a point. Hands and feet bend the elbow or knee on the way. */
export function dragJoint(params: DragJointParams): BodyPose {
  const { pose, bone, target, rig } = params
  const chain = DRAG_CHAINS[bone]

  if (!chain) {
    return pose
  }

  const [upper, lower] = chain
  const root = vecOf(rig.place(upper))

  if (isNil(lower)) {
    const direction = unitVec(subVec(vecOf(target), root))

    return { ...pose, limbs: { ...pose.limbs, [upper]: direction } }
  }

  const isArm = upper.startsWith('upperarm')
  const bend = isArm ? ELBOW_BACK : KNEE_FRONT

  const solved = solveLimb({
    root,
    target: vecOf(target),
    upper: pose.limbs[upper],
    lower: pose.limbs[lower],
    upperLength: rig.length(upper),
    lowerLength: rig.length(lower),
    bend,
  })

  const limbs = { ...pose.limbs, [upper]: solved.upper, [lower]: solved.lower }

  // A hand keeps its angle to the forearm. A foot stays flat on the floor.
  if (isArm) {
    const hand = bone as PoseLimb

    const turn = new Quaternion().setFromUnitVectors(
      new Vector3(...pose.limbs[lower]).normalize(),
      new Vector3(...solved.lower),
    )

    limbs[hand] = vecOf(new Vector3(...pose.limbs[hand]).applyQuaternion(turn))
  }

  return { ...pose, limbs }
}
