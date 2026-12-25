import { clamp, range } from 'lodash-es'

import type { Vec3 } from './camera-moves'
import type { CharacterBody } from './character-body'
import { SOFT_NAMES } from './face-warps'
import { curveAt } from './key-track'
import type { ClipMoment } from './object-motion'
import { bridged } from './pose-bridge'
import type { FaceWeights } from './scene-preset'
import { NO_LAG, type SkinLag } from './skin-field'
import { isUsed, type NumberKey, softKeys } from './soft-keys'
import { addVec, scaleVec, subVec } from './vector'

/** Softness of a normal face. */
export const DEFAULT_SOFTNESS = 0.35

const STEPS = 36

interface Spring {
  hertz: number

  /** 1 stops dead, 0 never stops. */
  damping: number
}

/** Rubber swings past the goal about twice, as in the cartoons people know. */
const RUBBER: Spring = { hertz: 3.1, damping: 0.3 }

/** Cheeks are quicker and calm down sooner. */
const FLESH: Spring = { hertz: 4.6, damping: 0.26 }

interface Pulse {
  ago: number
  share: number
}

/**
 * What a damped spring still feels of the past. A sum over the past instead of
 * a running simulation: any frame can be computed alone, so dragging the
 * playhead and saving the clip give the same picture.
 */
function springPulses(spring: Spring): Pulse[] {
  const { hertz, damping } = spring
  const speed = hertz * Math.PI * 2
  const swing = speed * Math.sqrt(1 - damping * damping)
  const seconds = 4.2 / (damping * speed)

  const pulses = range(STEPS).map((step): Pulse => {
    const ago = ((step + 0.5) / STEPS) * seconds

    return { ago, share: Math.exp(-damping * speed * ago) * Math.sin(swing * ago) }
  })

  const total = pulses.reduce((sum, pulse) => {
    return sum + pulse.share
  }, 0)

  return pulses.map(({ ago, share }) => {
    return { ago, share: share / total }
  })
}

const RUBBER_PULSES = springPulses(RUBBER)
const FLESH_PULSES = springPulses(FLESH)

/** The spring needs this long to arrive, so the goal moves a little early. */
const LEAD_SECONDS = 0.1

/** Stretch effects of a moment, with overshoot and wobble. */
export function softFace(body: CharacterBody, moment: ClipMoment): FaceWeights {
  const { seconds, clipSeconds } = moment
  const face: FaceWeights = {}
  const [first, second] = body.faceKeys

  for (const name of SOFT_NAMES) {
    if (!isUsed(body.faceKeys, name)) {
      continue
    }

    if (first && !second) {
      face[name] = first.weights[name]

      continue
    }

    const keys = softKeys(body.faceKeys, { name, clipSeconds })

    face[name] = RUBBER_PULSES.reduce((sum, { ago, share }) => {
      const [value = 0] = curveAt({ keys, at: Math.max(0, seconds + LEAD_SECONDS - ago) })

      return sum + value * share
    }, 0)
  }

  return face
}

const TURNING = ['spine_02', 'spine_03', 'neck_01', 'head'] as const
const RADIANS = Math.PI / 180

/** Turn of the head with everything below it, in degrees. Small turns simply add up. */
export function headTurns(body: CharacterBody): NumberKey[] {
  return body.poseKeys.map((key): NumberKey => {
    let sum: Vec3 = [0, 0, 0]

    for (const joint of TURNING) {
      sum = addVec(sum, key.pose.turns[joint] ?? [0, 0, 0])
    }

    return [key.at, sum]
  })
}

interface JawInput {
  moment: ClipMoment
  jawAt: (seconds: number) => number
}

/** How far loose flesh is behind the head and the jaw right now. */
export function fleshLag(body: CharacterBody, input: JawInput): SkinLag {
  const { moment, jawAt } = input
  const { seconds, clipSeconds } = moment
  const softness = body.softness ?? DEFAULT_SOFTNESS
  const isMoving = body.poseKeys.length > 1 || body.faceKeys.length > 1

  if (!isMoving && body.faceLoop === 'none' && !body.speech) {
    return { ...NO_LAG, softness }
  }

  const keys = headTurns(bridged(body, clipSeconds))
  const now = curveAt({ keys, at: moment.at }) as Vec3
  const jawNow = jawAt(seconds)
  let felt: Vec3 = [0, 0, 0]
  let jaw = 0

  for (const { ago, share } of FLESH_PULSES) {
    const then = Math.max(0, seconds - ago)
    const turn = curveAt({ keys, at: then / clipSeconds }) as Vec3

    felt = addVec(felt, scaleVec(turn, share))
    jaw += jawAt(then) * share
  }

  const late = scaleVec(subVec(felt, now), RADIANS)

  return {
    turn: [clamp(late[0], -0.35, 0.35), clamp(late[1], -0.35, 0.35), clamp(late[2], -0.35, 0.35)],
    drop: clamp((jaw - jawNow) * 0.012, -0.012, 0.012),
    softness,
  }
}
