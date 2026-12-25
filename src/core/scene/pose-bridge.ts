import { isEmpty, isNil, mapValues } from 'lodash-es'

import { type BodyPose, mirrorPose } from './body-pose'
import type { Vec3 } from './camera-moves'
import { type CharacterBody, poseAt, type PoseKey } from './character-body'
import type { ClipTime } from './clip'
import { CROUCH, named } from './motion-poses'
import { arm, arms, back, change, leg, STANDING, TOES_BACK } from './pose-builder'
import { poseDistance, type Posture, postureOf, waysBetween } from './posture'

/** Weight over the feet before the seat lets go. */
const OFF_THE_SEAT = change(CROUCH, { limbs: arms([0.2, -0.9, 0.3], [0, -0.7, 0.7]) })

const ONE_KNEE = change(named('one-knee'), {
  turns: { pelvis: [16, 0, 0], spine_01: [6, 0, 0], neck_01: [-8, 0, 0] },
})

/** Still on the ground: one leg folds under, a foot is planted, a hand carries the weight. */
const KNEE_UNDER = change(STANDING, {
  limbs: {
    ...leg('l', [
      [0.16, 0.62, 0.77],
      [0.02, -0.97, -0.2],
    ]),
    ...leg('r', [[0.62, -0.12, 0.72], [-0.5, -0.12, -0.85], TOES_BACK]),
    ...arm('l', [
      [0.2, -0.6, 0.75],
      [-0.1, -0.3, 0.95],
    ]),
    ...arm('r', [
      [0.45, -0.9, -0.15],
      [0.1, -0.98, 0.1],
      [0.3, -0.3, 0.9],
    ]),
  },
  turns: { pelvis: [12, 0, -10], ...back([20, 0, 4], [-8, 0, 0]) },
})

/** What a body looks like on its way through a hold. Lying poses are only ever the ends. */
const WAY_POSES: Partial<Record<Posture, BodyPose>> = {
  squat: named('squat'),
  'one-knee': ONE_KNEE,
  kneel: named('kneel'),
  fours: named('crawl'),
  floor: mirrorPose(named('sit-back')),
}

interface Link {
  ends: readonly [Posture, Posture]
  pose: BodyPose
}

/** Steps between two holds that need one. The left foot is planted in all of them. */
const LINKS: readonly Link[] = [
  { ends: ['chair', 'stand'], pose: OFF_THE_SEAT },
  { ends: ['floor', 'one-knee'], pose: KNEE_UNDER },
  { ends: ['floor', 'kneel'], pose: KNEE_UNDER },
]

function linkOf(from: Posture, to: Posture): BodyPose[] {
  return LINKS.filter(({ ends }) => {
    return from !== to && ends.includes(from) && ends.includes(to)
  }).map(({ pose }) => {
    return pose
  })
}

const RADIANS = Math.PI / 180

/** The same pose, turned around on the floor. */
function turnedPose(pose: BodyPose, deg: number): BodyPose {
  const [sin, cos] = [Math.sin(deg * RADIANS), Math.cos(deg * RADIANS)]
  const [bend, turn, lean] = pose.turns.pelvis ?? [0, 0, 0]

  return change(pose, {
    limbs: mapValues(pose.limbs, ([x, y, z]): Vec3 => {
      return [x * cos + z * sin, y, z * cos - x * sin]
    }),
    turns: { pelvis: [bend, turn + deg, lean] },
  })
}

/** Two poses this close need nothing in between. */
const ALIKE = 0.05

/** All holds and links from one posture to another, as seen with the left foot planted. */
function chainOf(start: Posture, end: Posture): BodyPose[] {
  const holds = [...waysBetween(start, end), end]
  let last = start

  return holds.flatMap((hold, index) => {
    const poses = linkOf(last, hold)
    const own = WAY_POSES[hold]

    last = hold

    if (own && index < holds.length - 1) {
      poses.push(own)
    }

    return poses
  })
}

function posesBetween(from: BodyPose, to: BodyPose): BodyPose[] {
  const [start, end] = [postureOf(from), postureOf(to)]

  if (start === end) {
    return []
  }

  const poses = chainOf(start, end)

  // One side for the whole way, so the same foot stays planted.
  const farOff = (way: readonly BodyPose[]): number => {
    const [first = from, last = first] = [way[0], way.at(-1)]

    return poseDistance(first, from) + poseDistance(last, to)
  }

  const mirrored = poses.map(mirrorPose)
  const isMirrored = farOff(mirrored) < farOff(poses)
  const better = isMirrored ? mirrored : poses
  const [turnFrom, turnTo] = [from.turns.pelvis?.[1] ?? 0, to.turns.pelvis?.[1] ?? 0]

  return better
    .map((pose, index) => {
      const share = (index + 1) / (better.length + 1)

      return turnedPose(pose, turnFrom + (turnTo - turnFrom) * share)
    })
    .filter((pose) => {
      return poseDistance(pose, from) > ALIKE && poseDistance(pose, to) > ALIKE
    })
}

/** Quicker than this it is a fall, and a fall has no steps. */
const LEAST_STEP_SECONDS = 0.32

/** With more time than this the body waits first and then moves at its own pace. */
const MOST_STEP_SECONDS = 0.95

function keysBetween(ends: [PoseKey, PoseKey], clipSeconds: number): PoseKey[] {
  const [from, to] = ends
  const seconds = (to.at - from.at) * clipSeconds

  if (seconds < LEAST_STEP_SECONDS * 2) {
    return []
  }

  const poses = posesBetween(from.pose, to.pose)
  const legs = poses.length + 1

  if (isEmpty(poses) || seconds < LEAST_STEP_SECONDS * legs) {
    return []
  }

  const step = Math.min(seconds / legs, MOST_STEP_SECONDS) / clipSeconds
  const start = to.at - step * legs
  const keys: PoseKey[] = []

  if (start - from.at > 0.01) {
    keys.push({ at: start, pose: from.pose })
  }

  return [
    ...keys,
    ...poses.map((pose, index) => {
      return { at: start + step * (index + 1), pose }
    }),
  ]
}

interface Bridged {
  clipSeconds: number
  body: CharacterBody
}

const bridgedBodies = new WeakMap<CharacterBody, Bridged>()

/**
 * The body with the steps nobody made a key for: over the knees when getting up,
 * down on a hand when lying down. Keys of the user stay as they are.
 */
export function bridged(body: CharacterBody, clipSeconds: number): CharacterBody {
  if (body.isBridged !== true || body.poseKeys.length < 2) {
    return body
  }

  const known = bridgedBodies.get(body)

  if (known?.clipSeconds === clipSeconds) {
    return known.body
  }

  const poseKeys = body.poseKeys.flatMap((key, index) => {
    const previous = body.poseKeys[index - 1]

    if (isNil(previous)) {
      return [key]
    }

    return [...keysBetween([previous, key], clipSeconds), key]
  })

  const next: CharacterBody = { ...body, poseKeys, isBridged: false }

  bridgedBodies.set(body, { clipSeconds, body: next })

  return next
}

/** Pose at one moment, with the steps between the keys. */
export function keyedPose(body: CharacterBody, time: ClipTime): BodyPose {
  return poseAt(bridged(body, time.clipSeconds), time.at)
}
