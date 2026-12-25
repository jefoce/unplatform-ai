import { isNil } from 'lodash-es'

import { legPlaces, REST_PLACES, trunkPart } from './body-places'
import { type BodyPose, POSE_LIMBS } from './body-pose'
import { floorRaise } from './body-reach'
import type { Vec3 } from './camera-moves'
import { dotVec, subVec, unitVec } from './vector'

/** Ways a body can go from one hold to the next without letting go of the floor. */
const NEXT = {
  stand: ['one-knee', 'squat', 'chair'],
  squat: ['stand', 'floor'],
  'one-knee': ['stand', 'kneel', 'floor'],
  kneel: ['one-knee', 'fours', 'floor'],
  fours: ['kneel', 'front'],
  chair: ['stand', 'floor'],
  floor: ['one-knee', 'squat', 'kneel', 'back', 'side', 'chair'],
  back: ['floor'],
  front: ['fours'],
  side: ['floor'],
} as const

/** What holds the body up. */
export type Posture = keyof typeof NEXT

/** Hips this high mean standing, whatever else the body does. All in meters over the floor. */
const STANDING_HIPS = 0.58
const FLOOR_HIPS = 0.32
const FLOOR_KNEE = 0.24

/** Feet closer than this under the hips carry the body, further ahead a seat does. */
const FEET_UNDER = 0.3

const UPRIGHT = 0.45
const FACING_FLOOR = 0.5

/** In the air nothing holds the body. */
const IN_AIR = 0.05

interface Heights {
  hips: number
  lowKnee: number
  highKnee: number
}

function heightsOf(pose: BodyPose): Heights {
  const raise = floorRaise(pose)

  const knees = (['left', 'right'] as const).map((side) => {
    return legPlaces(pose, side).knee[1] + raise
  })

  return {
    hips: REST_PLACES.pelvis[1] + raise,
    lowKnee: Math.min(...knees),
    highKnee: Math.max(...knees),
  }
}

/** Way the belly points, up or down. */
function bellyHeight(pose: BodyPose): number {
  const ahead: Vec3 = [REST_PLACES.pelvis[0], REST_PLACES.pelvis[1], REST_PLACES.pelvis[2] + 1]

  return trunkPart(pose, 'hips')(ahead)[1] - REST_PLACES.pelvis[1]
}

function lyingPosture(pose: BodyPose, heights: Heights): Posture {
  const belly = bellyHeight(pose)

  if (heights.hips > FLOOR_HIPS) {
    return 'fours'
  }

  if (belly > FACING_FLOOR) {
    return 'back'
  }

  if (belly < -FACING_FLOOR) {
    return 'front'
  }

  return 'side'
}

function feetAhead(pose: BodyPose): number {
  const ways = (['left', 'right'] as const).map((side) => {
    const { hip, ankle } = legPlaces(pose, side)

    return Math.hypot(ankle[0] - hip[0], ankle[2] - hip[2])
  })

  return Math.min(...ways)
}

function uprightPosture(pose: BodyPose, heights: Heights): Posture {
  const { hips, lowKnee, highKnee } = heights

  if (hips < FLOOR_HIPS) {
    return 'floor'
  }

  if (highKnee < FLOOR_KNEE) {
    return 'kneel'
  }

  if (lowKnee < FLOOR_KNEE) {
    return 'one-knee'
  }

  if (hips >= STANDING_HIPS) {
    return 'stand'
  }

  if (feetAhead(pose) < FEET_UNDER) {
    return 'squat'
  }

  return 'chair'
}

/** Reads any pose, also one made by hand, from where its parts are. */
export function postureOf(pose: BodyPose): Posture {
  if (pose.lift > IN_AIR) {
    return 'stand'
  }

  const heights = heightsOf(pose)
  const neck = trunkPart(pose, 'chest')(REST_PLACES.neck_01)
  const upright = unitVec(subVec(neck, REST_PLACES.pelvis))[1]

  if (upright < UPRIGHT && heights.hips < STANDING_HIPS) {
    return lyingPosture(pose, heights)
  }

  return uprightPosture(pose, heights)
}

/** Unlike 0 for the same pose, about 1 for a very different one. */
export function poseDistance(a: BodyPose, b: BodyPose): number {
  const limbs = POSE_LIMBS.reduce((sum, limb) => {
    return sum + (1 - dotVec(unitVec(a.limbs[limb]), unitVec(b.limbs[limb]))) / 2
  }, 0)

  const [bendA = 0, , leanA = 0] = a.turns.pelvis ?? []
  const [bendB = 0, , leanB = 0] = b.turns.pelvis ?? []

  return limbs / POSE_LIMBS.length + (Math.abs(bendA - bendB) + Math.abs(leanA - leanB)) / 180
}

/** The shortest way from one hold to another, without both ends. */
export function waysBetween(from: Posture, to: Posture): Posture[] {
  const cameFrom = new Map<Posture, Posture>()
  const queue: Posture[] = [from]

  for (const here of queue) {
    const nexts: readonly Posture[] = NEXT[here]

    for (const next of nexts) {
      if (next !== from && !cameFrom.has(next)) {
        cameFrom.set(next, here)
        queue.push(next)
      }
    }
  }

  const way: Posture[] = []
  let step = cameFrom.get(to)

  while (!isNil(step) && step !== from) {
    way.unshift(step)
    step = cameFrom.get(step)
  }

  return way
}
