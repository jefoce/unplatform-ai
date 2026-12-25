import { clamp } from 'lodash-es'

import type { FaceShape } from './face-shapes'
import { curveAt } from './key-track'
import type { FaceWeights } from './scene-preset'

/** A face holds an expression and then changes quickly, it does not drift for seconds. */
const CHANGE_SECONDS = 0.42

/** Eyes react first, then the brows, and the mouth last. */
const LEAD_SECONDS = { eye: 0.09, brow: 0.045, mouth: -0.02 } as const

/** One side of a face is always a little ahead of the other. */
const SIDE_SECONDS = 0.022
const SIDE_STRENGTH = 0.07

type FacePart = keyof typeof LEAD_SECONDS

function partOf(shape: FaceShape): FacePart {
  if (shape.startsWith('eye') || shape.startsWith('cheekSquint')) {
    return 'eye'
  }

  if (shape.startsWith('brow')) {
    return 'brow'
  }

  return 'mouth'
}

function sideOf(shape: FaceShape): number {
  if (shape.endsWith('Left')) {
    return 1
  }

  if (shape.endsWith('Right')) {
    return -1
  }

  return 0
}

/** `keys` are in seconds and in order. */
export interface FaceMoment {
  keys: readonly TimedFace[]
  seconds: number
}

interface TimedFace {
  seconds: number
  weights: FaceWeights
}

type NumberKey = [at: number, values: number[]]

/** Hold, change, hold: a key far from the last one starts to show just before its time. */
function shapeKeys(keys: readonly TimedFace[], shape: FaceShape): NumberKey[] {
  return keys.flatMap((key, index): NumberKey[] => {
    const previous = keys[index - 1]
    const own: NumberKey = [key.seconds, [key.weights[shape] ?? 0]]

    if (!previous || key.seconds - previous.seconds <= CHANGE_SECONDS) {
      return [own]
    }

    return [[key.seconds - CHANGE_SECONDS, [previous.weights[shape] ?? 0]], own]
  })
}

/** Strength of a shape at a moment, with the timing and unevenness of a living face. */
export function actedShape(moment: FaceMoment, shape: FaceShape): number {
  const { keys, seconds } = moment

  const isUsed = keys.some((key) => {
    return (key.weights[shape] ?? 0) > 0
  })

  if (!isUsed) {
    return 0
  }

  const side = sideOf(shape)
  const at = seconds + LEAD_SECONDS[partOf(shape)] + side * SIDE_SECONDS
  const [value = 0] = curveAt({ keys: shapeKeys(keys, shape), at })

  // Both eyes look the same way, everything else is slightly uneven.
  if (shape.startsWith('eyeLook') || keys.length === 1) {
    return clamp(value, 0, 1)
  }

  return clamp(value * (1 + side * SIDE_STRENGTH * Math.sin(seconds * 0.7 + 1)), 0, 1)
}

/** Slow uneven wave between -1 and 1. */
export function drift(seconds: number, seed: number): number {
  return Math.sin(seconds * 1.7 + seed) * 0.6 + Math.sin(seconds * 4.3 + seed * 2.1) * 0.4
}

/** Muscles at their limit shake: a wide open mouth under pressed brows. */
function tremble(seconds: number, face: FaceWeights): number {
  const effort = Math.min(face.jawOpen ?? 0, face.browDownRight ?? 0)
  const shake = Math.sin(seconds * 53) * 0.6 + Math.sin(seconds * 37 + 1) * 0.4

  return shake * Math.max(0, effort - 0.4) * 0.11
}

/** Tiny moves that never stop on a real face. Added on top, so a still face stays still. */
export function lifeAt(seconds: number, face: FaceWeights): FaceWeights {
  const strongest = Math.max(0, face.mouthSmileLeft ?? 0, face.browDownLeft ?? 0, face.jawOpen ?? 0)
  const strength = 0.02 + strongest * 0.045
  const strain = tremble(seconds, face)

  return {
    jawOpen: strain,
    noseSneerLeft: strain * 0.8,
    noseSneerRight: strain,
    browInnerUp: Math.max(0, drift(seconds, 1)) * strength,
    browOuterUpLeft: Math.max(0, drift(seconds, 2.4)) * strength,
    cheekSquintLeft: Math.max(0, drift(seconds, 4)) * strength,
    cheekSquintRight: Math.max(0, drift(seconds, 4.4)) * strength,
    mouthSmileLeft: Math.max(0, drift(seconds, 6)) * strength,
    mouthPressRight: Math.max(0, drift(seconds, 8)) * strength,
    eyeSquintLeft: Math.max(0, drift(seconds, 9)) * strength,
    eyeSquintRight: Math.max(0, drift(seconds, 9.2)) * strength,
  }
}

/** The scan lowers the lids with the eyes. Looking up opens them a little more than it does. */
export function lidsFor(face: FaceWeights): FaceWeights {
  return {
    eyeWideLeft: (face.eyeLookUpLeft ?? 0) * 0.1,
    eyeWideRight: (face.eyeLookUpRight ?? 0) * 0.1,
  }
}
