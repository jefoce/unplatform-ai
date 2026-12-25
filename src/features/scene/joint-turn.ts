import { Quaternion } from 'three'

import type { BodyPose, PoseJoint, TrunkJoint } from '@/core/scene/body-pose'
import type { Vec3 } from '@/core/scene/camera-moves'

import { rotateJoint } from './joint-edits'
import type { PosingTarget } from './pose-pointer'
import { turnOf } from './rig'

/** A joint in the hand of the user. `start` is the turn of the rings when they appeared. */
export interface JointTurn {
  target: PosingTarget
  joint: PoseJoint
  start: Quaternion
}

/** Pose after the rings were turned to a new place in the world. */
export function poseTurnedTo(turn: JointTurn, rings: Quaternion): BodyPose {
  const { target, joint, start } = turn
  const { character, pose } = target
  const facing = character.root.getWorldQuaternion(new Quaternion())
  const world = rings.clone().multiply(start.clone().invert())
  const delta = facing.clone().invert().multiply(world).multiply(facing)

  return rotateJoint({ pose, joint, delta, rig: character.prepare(pose) })
}

interface ExactTurn {
  joint: TrunkJoint
  turnDeg: Vec3
}

/** Sets the exact turn of a trunk joint. Arms and legs attached to it go along. */
export function poseWithTurn(target: PosingTarget, exact: ExactTurn): BodyPose {
  const { joint, turnDeg } = exact
  const { character, pose } = target
  const rig = character.prepare(pose)
  const wanted = rig.frameOf(joint).multiply(turnOf(turnDeg))
  const delta = wanted.multiply(rig.turned(joint).invert())
  const turned = rotateJoint({ pose, joint, delta, rig })

  // The typed numbers stay as they are, without a round trip through the turn.
  return { ...turned, turns: { ...turned.turns, [joint]: turnDeg } }
}
