import { isNil } from 'lodash-es'
import { type Bone, MathUtils, type Object3D, Quaternion, Vector3 } from 'three'

import type { BodyBuild } from '@/core/scene/body-build'
import {
  type BodyPose,
  isPoseLimb,
  type PoseJoint,
  type PoseLimb,
  TRUNK_JOINTS,
  type TrunkJoint,
} from '@/core/scene/body-pose'
import { floorRaise } from '@/core/scene/body-reach'
import type { Vec3 } from '@/core/scene/camera-moves'

/** The bone each limb points at. */
export const LIMB_ENDS = {
  upperarm_l: 'lowerarm_l',
  lowerarm_l: 'hand_l',
  hand_l: 'middle_01_l',
  upperarm_r: 'lowerarm_r',
  lowerarm_r: 'hand_r',
  hand_r: 'middle_01_r',
  thigh_l: 'calf_l',
  calf_l: 'foot_l',
  foot_l: 'ball_l',
  thigh_r: 'calf_r',
  calf_r: 'foot_r',
  foot_r: 'ball_r',
} satisfies Record<PoseLimb, string>

const FINGERS = ['thumb', 'index', 'middle', 'ring', 'pinky'] as const

/** Degrees each finger bone turns in a full fist. */
const CURL_DEG = { thumb: [18, 38, 48], finger: [68, 92, 58] } as const

/** From the ball of the foot to the end of the toes, and half their thickness. */
const TOES = 0.066
const TOE_FLESH = 0.012

/** Toes bend up this far, not more. */
const MOST_TOE_BEND = MathUtils.degToRad(65)

const UP = new Vector3(0, 1, 0)

const NO_TURN = new Quaternion()

interface RigNode {
  node: Object3D
  isBone: boolean
  parent: number
  restTurn: Quaternion
  restPlace: Vector3

  /** Place at rest in character space. */
  origin: Vector3

  /** Turn at rest in character space. */
  restWorld: Quaternion

  /** Turn and place in character space after the last `solve`. */
  turn: Quaternion
  place: Vector3
  carried: Quaternion
}

interface FingerBone {
  index: number
  side: 'left' | 'right'
  finger: number
  axis: Vector3
  deg: number
}

function isTrunkJoint(name: string): name is TrunkJoint {
  return (TRUNK_JOINTS as readonly string[]).includes(name)
}

/** Lean first, then bend, then turn: how a person would describe it. */
export function turnOf([x, y, z]: Vec3): Quaternion {
  const bend = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), MathUtils.degToRad(x))
  const turn = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), MathUtils.degToRad(y))
  const lean = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), MathUtils.degToRad(z))

  return turn.multiply(bend).multiply(lean)
}

/**
 * Turns a pose into bone turns. It works in character space with its own numbers,
 * so it needs no matrix updates and joint places are ready right after.
 */
export class Rig {
  /** Shape of the person. Heavier ones stand on a thicker sole. */
  build: BodyBuild | undefined = undefined
  readonly #nodes: RigNode[] = []
  readonly #byName = new Map<string, number>()
  readonly #fingers: FingerBone[] = []

  constructor(root: Object3D) {
    this.#collect(root, -1)

    for (const side of ['l', 'r'] as const) {
      this.#readHand(side)
    }
  }

  #collect(node: Object3D, parent: number): void {
    const above = this.#nodes[parent]
    const restTurn = node.quaternion.clone()
    const restPlace = node.position.clone()
    const restWorld = restTurn.clone()
    const place = restPlace.clone()

    if (above) {
      restWorld.premultiply(above.restWorld)
      place.applyQuaternion(above.restWorld).add(above.place)
    }

    const index = this.#nodes.length

    this.#nodes.push({
      node,
      parent,
      restTurn,
      restPlace,
      restWorld,
      place,
      origin: place.clone(),
      isBone: (node as Bone).isBone,
      turn: restWorld.clone(),
      carried: restWorld.clone(),
    })

    this.#byName.set(node.name, index)

    for (const child of node.children) {
      this.#collect(child, index)
    }
  }

  #node(name: string): RigNode {
    const node = this.#nodes[this.#byName.get(name) ?? -1]

    if (!node) {
      throw new Error(`The character has no ${name} bone`)
    }

    return node
  }

  /** Finds the palm from the rest pose, so fingers curl inward on any rig. */
  #readHand(side: 'l' | 'r'): void {
    const hand = side === 'l' ? 'left' : 'right'
    const wrist = this.#node(`hand_${side}`).place
    const across = this.#node(`index_01_${side}`).place.clone()
    const forward = this.#node(`middle_01_${side}`).place.clone().sub(wrist)

    across.sub(this.#node(`pinky_01_${side}`).place)

    const palm = forward.clone().cross(across).normalize()
    const thumb = this.#node(`thumb_03_${side}`).place.clone().sub(wrist)

    if (palm.dot(thumb) < 0) {
      palm.negate()
    }

    for (const [finger, name] of FINGERS.entries()) {
      const isThumb = name === 'thumb'
      const degrees = isThumb ? CURL_DEG.thumb : CURL_DEG.finger

      const inward = palm.clone()

      // The thumb closes across the palm, the other fingers down into it.
      if (isThumb) {
        inward.multiplyScalar(0.6).sub(across.clone().normalize())
      }

      const start = this.#node(`${name}_01_${side}`).place
      const along = this.#node(`${name}_03_${side}`).place.clone().sub(start)
      const axis = along.cross(inward).normalize()

      for (const [joint, deg] of degrees.entries()) {
        const index = this.#byName.get(`${name}_0${String(joint + 1)}_${side}`) ?? -1
        const rest = this.#nodes[index]?.restWorld.clone().invert() ?? new Quaternion()

        this.#fingers.push({
          index,
          finger,
          deg,
          side: hand,
          axis: axis.clone().applyQuaternion(rest),
        })
      }
    }
  }

  solve(pose: BodyPose): void {
    const curls = this.#curls(pose)
    const floor = -floorRaise(pose, this.build) - pose.lift

    for (const [index, entry] of this.#nodes.entries()) {
      const above = this.#nodes[entry.parent]
      const { node, turn, place, carried } = entry
      const { name } = node

      carried.copy(entry.restTurn)
      place.copy(entry.restPlace)

      if (above) {
        carried.premultiply(above.turn)
        place.applyQuaternion(above.turn).add(above.place)
      }

      turn.copy(carried)
      turn.multiply(curls.get(index) ?? NO_TURN)
      this.#turnJoint(entry, pose)

      if (name === 'ball_l' || name === 'ball_r') {
        this.#bendToes(entry, floor)
      }

      if (entry.isBone) {
        node.quaternion.copy(turn).premultiply((above?.turn ?? NO_TURN).clone().invert())
      }
    }
  }

  #curls(pose: BodyPose): Map<number, Quaternion> {
    return new Map(
      this.#fingers.map(({ index, side, finger, axis, deg }) => {
        const curl = (pose.hands[side][finger] ?? 0) * MathUtils.degToRad(deg)

        return [index, new Quaternion().setFromAxisAngle(axis, curl)]
      }),
    )
  }

  #turnJoint(entry: RigNode, pose: BodyPose): void {
    const { name } = entry.node

    if (isTrunkJoint(name)) {
      this.#turnTrunk(entry, pose.turns[name])
    } else if (isPoseLimb(name as PoseJoint)) {
      this.#aimLimb(entry, pose)
    }
  }

  /** Toes that would go through the floor lie on it, as in a step or on one knee. */
  #bendToes(entry: RigNode, floor: number): void {
    const ahead = new Vector3(0, 0, 1).applyQuaternion(this.#frame(entry))
    const lowest = Math.min(1, Math.max(-1, (floor + TOE_FLESH - entry.place.y) / TOES))

    if (ahead.y >= lowest) {
      return
    }

    const axis = new Vector3().crossVectors(ahead, UP)

    // Toes that point straight down bend forward over the ball, around the foot's own side.
    if (axis.lengthSq() < 0.0001) {
      axis.set(-1, 0, 0).applyQuaternion(this.#frame(entry))
    }

    const bend = Math.min(MOST_TOE_BEND, Math.asin(lowest) - Math.asin(ahead.y))

    entry.turn.premultiply(new Quaternion().setFromAxisAngle(axis.normalize(), bend))
  }

  /** Character axes as the parent carries them. */
  #frame(entry: RigNode): Quaternion {
    return entry.carried.clone().multiply(entry.restWorld.clone().invert())
  }

  #turnTrunk(entry: RigNode, turnDeg: Vec3 | undefined): void {
    if (isNil(turnDeg)) {
      return
    }

    const frame = this.#frame(entry)
    const back = frame.clone().invert()

    entry.turn.premultiply(frame.multiply(turnOf(turnDeg)).multiply(back))
  }

  #aimLimb(entry: RigNode, pose: BodyPose): void {
    const limb = entry.node.name as PoseLimb
    const direction = new Vector3(...pose.limbs[limb]).normalize()
    const from = this.#node(LIMB_ENDS[limb]).restPlace.clone().applyQuaternion(entry.carried)

    entry.turn.premultiply(new Quaternion().setFromUnitVectors(from.normalize(), direction))

    entry.turn.premultiply(
      new Quaternion().setFromAxisAngle(direction, MathUtils.degToRad(pose.twists[limb] ?? 0)),
    )
  }

  /** Place of a bone in character space. */
  place(name: string): Vector3 {
    return this.#node(name).place
  }

  /** Place of a bone in the resting character. */
  restPlace(name: string): Vector3 {
    return this.#node(name).origin
  }

  /** Turn of a bone away from rest, in character space. */
  turned(name: string): Quaternion {
    const entry = this.#node(name)

    return entry.turn.clone().multiply(entry.restWorld.clone().invert())
  }

  /** Character axes at a trunk joint, before its own turn. */
  frameOf(name: string): Quaternion {
    return this.#frame(this.#node(name))
  }

  /** How a limb is turned when it is aimed without a twist. */
  aimedTurn(limb: PoseLimb, direction: Vec3): Quaternion {
    const entry = this.#node(limb)
    const from = this.#node(LIMB_ENDS[limb]).restPlace.clone().applyQuaternion(entry.carried)

    return new Quaternion()
      .setFromUnitVectors(from.normalize(), new Vector3(...direction).normalize())
      .multiply(entry.carried)
  }

  limbTurn(limb: PoseLimb): Quaternion {
    return this.#node(limb).turn.clone()
  }

  length(limb: PoseLimb): number {
    return this.#node(LIMB_ENDS[limb]).restPlace.length()
  }
}
