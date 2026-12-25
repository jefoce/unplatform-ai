import { clamp, uniq } from 'lodash-es'

import {
  type BodyPose,
  type Fingers,
  POSE_LIMBS,
  poseFromNumbers,
  type PoseLimb,
  poseNumbers,
  type PoseTurns,
  TRUNK_JOINTS,
  type TrunkJoint,
} from './body-pose'
import type { Vec3 } from './camera-moves'
import { type CharacterBody, poseAt } from './character-body'
import { drift } from './face-acting'
import type { ClipMoment } from './object-motion'
import { change } from './pose-builder'
import { voiceStress } from './speech'
import { addVec, unitVec } from './vector'

/** How a part of the body follows its keys: like a weight on a damped spring. */
interface Response {
  hertz: number

  /** 1 stops dead, below that it swings past the goal once and settles. */
  damping: number

  /** Seconds before it starts to move. */
  delay: number
}

/** Hips, legs and head are steered. Everything else hangs on them and arrives later. */
const STEERED: Response = { hertz: 0, damping: 1, delay: 0 }
const SPINE: Response = { hertz: 4.6, damping: 0.85, delay: 0 }
const CHEST: Response = { hertz: 4, damping: 0.75, delay: 0 }
const UPPER_ARM: Response = { hertz: 3.3, damping: 0.64, delay: 0 }
const LOWER_ARM: Response = { hertz: 3, damping: 0.58, delay: 0.02 }
const HAND: Response = { hertz: 2.8, damping: 0.55, delay: 0.04 }
const FINGERS: Response = { hertz: 3, damping: 0.8, delay: 0.08 }

const TRUNK = {
  pelvis: STEERED,
  spine_01: SPINE,
  spine_02: SPINE,
  spine_03: CHEST,
  neck_01: SPINE,
  head: STEERED,
  clavicle_l: CHEST,
  clavicle_r: CHEST,
} satisfies Record<TrunkJoint, Response>

function limbResponse(limb: PoseLimb): Response {
  if (limb.startsWith('upperarm')) {
    return UPPER_ARM
  }

  if (limb.startsWith('lowerarm')) {
    return LOWER_ARM
  }

  if (limb.startsWith('hand')) {
    return HAND
  }

  return STEERED
}

const FINGER_COUNT = 10

/** Response of every number of a pose, in the order of `poseNumbers`. */
const RESPONSES: readonly Response[] = [
  ...POSE_LIMBS.flatMap((limb) => {
    return Array.from({ length: 3 }, () => {
      return limbResponse(limb)
    })
  }),
  ...POSE_LIMBS.map(limbResponse),
  ...TRUNK_JOINTS.flatMap((joint) => {
    return Array.from({ length: 3 }, () => {
      return TRUNK[joint]
    })
  }),
  ...Array.from({ length: FINGER_COUNT }, () => {
    return FINGERS
  }),
  STEERED,
]

const STEP_SECONDS = 0.036
const STEPS = 14

/** Keys are known ahead, so a gesture starts a little early and lands on its key. */
const LEAD_SECONDS = 0.055

/**
 * What a spring still feels of each past step. A sum over the past instead of a
 * running simulation, so any frame can be computed alone.
 */
function pastShares(response: Response): number[] {
  const { hertz, damping, delay } = response
  const speed = hertz * Math.PI * 2
  const swing = speed * Math.sqrt(1 - damping * damping)

  const shares = Array.from({ length: STEPS }, (_value, step) => {
    const ago = Math.max(0, (step + 0.5) * STEP_SECONDS - delay)

    return Math.exp(-damping * speed * ago) * Math.sin(swing * ago)
  })

  const total = shares.reduce((sum, share) => {
    return sum + share
  }, 0)

  return shares.map((share) => {
    return share / total
  })
}

const SHARES = new Map(
  uniq(RESPONSES)
    .filter((response) => {
      return response !== STEERED
    })
    .map((response) => {
      return [response, pastShares(response)]
    }),
)

/** The pose of a moment as weight and muscles would have it: late, a bit too far, then still. */
export function flowingPose(body: CharacterBody, moment: ClipMoment): BodyPose {
  const { at, seconds, clipSeconds } = moment

  if (body.isAlive === false || body.poseKeys.length === 1) {
    return poseAt(body, at)
  }

  const now = poseNumbers(poseAt(body, at))

  const past = Array.from({ length: STEPS }, (_value, step) => {
    const then = seconds + LEAD_SECONDS - (step + 0.5) * STEP_SECONDS

    return poseNumbers(poseAt(body, clamp(then / clipSeconds, 0, 1)))
  })

  return poseFromNumbers(
    RESPONSES.map((response, index) => {
      const shares = SHARES.get(response)

      if (!shares) {
        return now[index] ?? 0
      }

      let sum = 0

      for (const [step, share] of shares.entries()) {
        sum += share * (past[step]?.[index] ?? 0)
      }

      return sum
    }),
  )
}

/** A number that is different for every person, so two of them never breathe as one. */
export function personSeed(id: string): number {
  let sum = 0

  for (const letter of id) {
    sum = (sum * 31 + letter.charCodeAt(0)) % 9973
  }

  return sum / 100
}

const BREATH_SECONDS = 3.7

interface LifeParams {
  body: CharacterBody
  seconds: number
  seed: number
}

function addTurns(turns: PoseTurns, extra: Partial<Record<TrunkJoint, Vec3>>): PoseTurns {
  const next: PoseTurns = { ...turns }

  for (const joint of TRUNK_JOINTS) {
    const more = extra[joint]

    if (more) {
      next[joint] = addVec(turns[joint] ?? [0, 0, 0], more)
    }
  }

  return next
}

/** Breath, balance and the small head moves of someone who talks. All in degrees. */
function trunkLife(params: LifeParams): Partial<Record<TrunkJoint, Vec3>> {
  const { body, seconds, seed } = params
  const breath = Math.sin(((seconds + seed) / BREATH_SECONDS) * Math.PI * 2)
  const slow = seconds * 0.55
  const sway = drift(slow, seed)
  const turn = drift(slow, seed + 2)
  let nod = 0
  let talk = 0

  if (body.speech) {
    const stress = voiceStress(body.speech, seconds)

    nod = stress.accent * 9
    talk = stress.presence
  }

  return {
    pelvis: [0, turn * 0.9, sway * 1.1],
    spine_01: [0, 0, -sway * 0.8],
    spine_02: [-breath * 0.4, 0, -sway * 0.5],
    spine_03: [-breath * 0.9 + nod * 0.2, 0, 0],
    clavicle_l: [0, 0, breath * 1.1],
    clavicle_r: [0, 0, -breath * 1.1],
    neck_01: [breath * 0.6 + nod * 0.4, drift(seconds * 0.8, seed + 4) * talk * 2, 0],
    head: [
      breath * 0.5 + nod * 0.6 + drift(seconds * 0.7, seed + 6) * 0.8,
      drift(seconds * 0.6, seed + 8) * (1.2 + talk * 2.5),
      drift(seconds * 0.5, seed + 10) * (0.7 + talk * 1.6),
    ],
  }
}

/** Arms hang from a breathing chest and are never quite still, hands less than fingers. */
function armLife(pose: BodyPose, params: LifeParams): Partial<Record<PoseLimb, Vec3>> {
  const { seconds, seed } = params
  const limbs: Partial<Record<PoseLimb, Vec3>> = {}

  for (const [index, limb] of POSE_LIMBS.entries()) {
    if (!/arm|hand/.test(limb)) {
      continue
    }

    const isHand = limb.startsWith('hand')
    const size = isHand ? 0.03 : 0.013
    const own = seed + index * 3

    limbs[limb] = addVec(unitVec(pose.limbs[limb]), [
      drift(seconds * 0.6, own) * size,
      drift(seconds * 0.5, own + 1) * size,
      drift(seconds * 0.7, own + 2) * size,
    ])
  }

  return limbs
}

function fingerLife(fingers: Fingers, params: LifeParams): Fingers {
  const { seconds, seed } = params

  return fingers.map((curl, finger) => {
    return clamp(curl + drift(seconds * 0.6, seed + finger * 0.7) * 0.05, -0.5, 1)
  }) as Fingers
}

/** Slow shift of the weight from one foot to the other, in meters. */
export function weightSway(params: LifeParams): Vec3 {
  const { body, seconds, seed } = params

  if (body.isAlive === false) {
    return [0, 0, 0]
  }

  return [drift(seconds * 0.4, seed + 12) * 0.02, 0, drift(seconds * 0.5, seed + 14) * 0.007]
}

/** What a living body does by itself, on top of any pose. */
export function withLife(pose: BodyPose, params: LifeParams): BodyPose {
  if (params.body.isAlive === false) {
    return pose
  }

  const other = { ...params, seed: params.seed + 5 }

  return change(pose, {
    limbs: armLife(pose, params),
    turns: addTurns(pose.turns, trunkLife(params)),
    left: fingerLife(pose.hands.left, params),
    right: fingerLife(pose.hands.right, other),
  })
}
