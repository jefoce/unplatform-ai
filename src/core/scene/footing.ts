import { clamp } from 'lodash-es'

import { CALF, hipOf, legPlaces, massCenter, REST_PLACES, THIGH } from './body-places'
import type { BodyPose, HandSide } from './body-pose'
import type { Vec3 } from './camera-moves'
import { solveLimb } from './limb-solver'
import { change, STANDING } from './pose-builder'
import type { FaceWeights } from './scene-preset'
import { addVec, scaleVec, subVec } from './vector'

const SIDES: readonly HandSide[] = ['left', 'right']

/** Height of an ankle in a flat foot. */
const ANKLE_HEIGHT = 0.06

/** A foot this much higher than the other one carries hardly any weight. */
const LIFT_METERS = 0.022

interface Foot {
  place: Vec3

  /** Share of the weight on this foot, both together are 1. */
  weight: number
}

interface Feet {
  left: Foot
  right: Foot

  /** Height of the lowest sole, from the origin of the pose. */
  floor: number
}

interface Sole {
  place: Vec3
  height: number
}

function sole(pose: BodyPose, side: HandSide): Sole {
  const { ankle, toes } = legPlaces(pose, side)

  return {
    place: scaleVec(addVec(ankle, toes), 0.5),
    height: Math.min(ankle[1] - ANKLE_HEIGHT, toes[1]),
  }
}

/** How far each foot is lifted above the other one, in meters. */
export interface FootLifts {
  left: number
  right: number
}

export function footLifts(pose: BodyPose): FootLifts {
  const left = sole(pose, 'left').height
  const right = sole(pose, 'right').height
  const floor = Math.min(left, right)

  return { left: left - floor, right: right - floor }
}

/** Both feet and how much each of them carries. The lower one carries more. */
export function feetOf(pose: BodyPose, lifts: FootLifts = footLifts(pose)): Feet {
  const left = sole(pose, 'left')
  const right = sole(pose, 'right')
  const floor = Math.min(left.height, right.height)
  const onLeft = Math.exp(-lifts.left / LIFT_METERS)
  const onRight = Math.exp(-lifts.right / LIFT_METERS)
  const all = onLeft + onRight

  return {
    left: { place: left.place, weight: onLeft / all },
    right: { place: right.place, weight: onRight / all },
    floor,
  }
}

/** Where the weight rests, on the floor. */
function supportOf(feet: Feet): Vec3 {
  return addVec(
    scaleVec(feet.left.place, feet.left.weight),
    scaleVec(feet.right.place, feet.right.weight),
  )
}

/** 1 for someone on their feet, 0 for sitting, kneeling and lying. */
function standingShare(feet: Feet): number {
  return clamp((REST_PLACES.pelvis[1] - feet.floor - 0.5) / 0.18, 0, 1)
}

/** Moves the hips over feet that stay where they are. The knees give as needed. */
export function shiftHips(pose: BodyPose, by: Vec3): BodyPose {
  // Straight legs reach a little less far to the side, so the hips sink.
  const sink = (by[0] ** 2 + by[2] ** 2) / 1.5
  const move: Vec3 = [by[0], by[1] - sink, by[2]]
  let next = pose

  for (const side of SIDES) {
    const isLeft = side === 'left'
    const end = isLeft ? 'l' : 'r'

    const { upper, lower } = solveLimb({
      root: hipOf(pose, side),
      target: subVec(legPlaces(pose, side).ankle, move),
      upper: pose.limbs[`thigh_${end}`],
      lower: pose.limbs[`calf_${end}`],
      upperLength: THIGH,
      lowerLength: CALF,
      bend: [0, 0, 1],
    })

    next = change(next, { limbs: { [`thigh_${end}`]: upper, [`calf_${end}`]: lower } })
  }

  return next
}

/** A foot without weight is carried this high over the floor. */
const CLEARANCE = 0.03

/** Below this share of the weight a foot is free to move. */
const FREE_WEIGHT = 0.2

/** Lifts a foot that carries nothing, so it swings through the air and never scrapes the floor. */
function withFreeFeet(pose: BodyPose, feet: Feet): BodyPose {
  let next = pose

  for (const side of SIDES) {
    const isLeft = side === 'left'
    const end = isLeft ? 'l' : 'r'
    const freedom = clamp(1 - feet[side].weight / FREE_WEIGHT, 0, 1)
    const { height } = sole(pose, side)
    const lift = Math.max(0, CLEARANCE - (height - feet.floor)) * freedom

    if (lift > 0) {
      const { upper, lower } = solveLimb({
        root: hipOf(pose, side),
        target: addVec(legPlaces(pose, side).ankle, [0, lift, 0]),
        upper: pose.limbs[`thigh_${end}`],
        lower: pose.limbs[`calf_${end}`],
        upperLength: THIGH,
        lowerLength: CALF,
        bend: [0, 0, 1],
      })

      next = change(next, { limbs: { [`thigh_${end}`]: upper, [`calf_${end}`]: lower } })
    }
  }

  return next
}

/** How far the weight is off the feet of a pose. */
function leanOf(pose: BodyPose, feet: Feet): Vec3 {
  return subVec(massCenter(pose), supportOf(feet))
}

/** Plain standing is balanced, although its numbers are not exactly 0. */
const REST_LEAN = leanOf(STANDING, feetOf(STANDING))

/** People stay a little out of balance while they move, and the hips can only go so far. */
const CORRECTION = 0.6
const MOST_SHIFT = 0.09

const anchors = new WeakMap<BodyPose, Feet>()

/** The feet of the first pose of a clip. They mark where the person stands. */
function anchorOf(pose: BodyPose): Feet {
  const known = anchors.get(pose)

  if (known) {
    return known
  }

  const feet = feetOf(pose)

  anchors.set(pose, feet)

  return feet
}

interface GroundParams {
  pose: BodyPose

  /** First pose of the clip. */
  base: BodyPose

  /** Slow shift of weight from foot to foot, in meters. */
  sway: Vec3

  /** Which foot is about to lift or has just landed. */
  lifts: FootLifts

  /** 0 while the person walks through the scene, where the steps do this work. */
  strength: number
}

export interface GroundedPose {
  pose: BodyPose

  /** How far the whole body moves on the floor, in its own space. */
  offset: Vec3

  /** Where the eyes are, for someone who looks at something. */
  eyes?: FaceWeights
}

/**
 * Feet stay where they stand and the body moves over them, as gravity wants it:
 * the hips go back in a bow and over the standing foot when the other one lifts.
 */
export function grounded(params: GroundParams): GroundedPose {
  const { base, sway, lifts, strength } = params

  if (strength <= 0) {
    return { pose: params.pose, offset: [0, 0, 0] }
  }

  const first = feetOf(params.pose, lifts)
  const share = standingShare(first) * strength
  let { pose } = params

  if (share > 0) {
    const lean = subVec(leanOf(pose, first), REST_LEAN)
    const back = scaleVec([lean[0], 0, lean[2]], -CORRECTION)
    const size = Math.hypot(back[0], back[2])
    const kept = Math.min(1, MOST_SHIFT / Math.max(size, 0.0001))

    pose = withFreeFeet(shiftHips(pose, scaleVec(addVec(scaleVec(back, kept), sway), share)), first)
  }

  const feet = feetOf(pose, lifts)
  const marks = anchorOf(base)
  const left = scaleVec(subVec(marks.left.place, feet.left.place), feet.left.weight)
  const right = scaleVec(subVec(marks.right.place, feet.right.place), feet.right.weight)
  const [x, , z] = scaleVec(addVec(left, right), strength)

  return { pose, offset: [x, 0, z] }
}
