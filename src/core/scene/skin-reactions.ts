import { clamp } from 'lodash-es'

import type { FaceWeights } from './scene-preset'
import type { SkinField } from './skin-field'
import { dotVec, lengthVec, subVec, unitVec } from './vector'

/** Meters a pull goes until the lips are fully off the teeth. */
const FULL_PULL = 0.05

interface Sides {
  left: number
  right: number
}

/** How far each mouth corner is pulled away, 0 to 1. */
function mouthPulls(field: SkinField): Sides {
  const sides: Sides = { left: 0, right: 0 }

  for (const { from, by } of field.pulls) {
    const isMouth = Math.abs(Math.abs(from[0]) - 0.0236) < 0.001 && from[1] < 1.5
    const side = from[0] > 0 ? 'left' : 'right'

    if (isMouth) {
      sides[side] = clamp(lengthVec(by) / FULL_PULL, 0, 1)
    }
  }

  return sides
}

/** How hard hands press on each cheek, 0 to 1. */
function squeezes(field: SkinField): Sides {
  const sides: Sides = { left: 0, right: 0 }

  for (const { center, radius } of field.touches) {
    const side = center[0] > 0 ? 'left' : 'right'
    const cheek = side === 'left' ? 0.058 : -0.058
    const way = subVec([cheek, 1.505, 0.085], center)
    const inward = unitVec([0 - cheek, 0, -0.01])
    const aside = lengthVec(way) - Math.abs(dotVec(way, inward))
    const depth = radius - dotVec(way, inward)

    if (aside < 0.02 && depth > 0) {
      sides[side] = Math.max(sides[side], clamp(depth / 0.025, 0, 1))
    }
  }

  return sides
}

function plus(weight: number | undefined, extra: number): number {
  return clamp((weight ?? 0) + extra, 0, 1)
}

/** A lid that is held open by the eye behind it. */
function lids(pop: number, weight: number | undefined): number {
  return (weight ?? 0) * (1 - clamp(pop * 1.5, 0, 1))
}

/**
 * What skin does by itself: a pulled corner lifts the lips off the teeth,
 * squeezed cheeks push the lips forward, and a popped eye cannot squint.
 */
export function withReactions(face: FaceWeights, field: SkinField): FaceWeights {
  const pull = mouthPulls(field)
  const press = squeezes(field)
  const squeeze = Math.min(press.left, press.right)

  const pop = Math.max(0, field.lids.left, field.lids.right)

  if (pull.left + pull.right + squeeze + pop === 0) {
    return face
  }

  return {
    ...face,
    eyeBlinkLeft: lids(field.lids.left, face.eyeBlinkLeft),
    eyeBlinkRight: lids(field.lids.right, face.eyeBlinkRight),
    eyeSquintLeft: lids(field.lids.left, face.eyeSquintLeft),
    eyeSquintRight: lids(field.lids.right, face.eyeSquintRight),
    mouthUpperUpLeft: plus(face.mouthUpperUpLeft, pull.left * 0.3),
    mouthUpperUpRight: plus(face.mouthUpperUpRight, pull.right * 0.3),
    mouthLowerDownLeft: plus(face.mouthLowerDownLeft, pull.left * 0.55),
    mouthLowerDownRight: plus(face.mouthLowerDownRight, pull.right * 0.55),
    mouthFunnel: plus(face.mouthFunnel, squeeze * 0.55),
    mouthPucker: plus(face.mouthPucker, squeeze * 0.35),
    mouthStretchLeft: (face.mouthStretchLeft ?? 0) * (1 - squeeze),
    mouthStretchRight: (face.mouthStretchRight ?? 0) * (1 - squeeze),
  }
}
