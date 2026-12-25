import { clamp } from 'lodash-es'

import type { Vec3 } from './camera-moves'
import { addVec, dotVec, lengthVec, scaleVec, subVec, unitVec } from './vector'

/** `root` is the shoulder or hip, `target` the wanted place of the wrist or ankle. */
interface SolveLimbParams {
  root: Vec3
  target: Vec3

  /** Current directions of both halves. The elbow or knee stays on the side it bends to now. */
  upper: Vec3
  lower: Vec3
  upperLength: number
  lowerLength: number

  /** Side to bend to when the limb is straight. */
  bend: Vec3
}

interface SolvedLimb {
  upper: Vec3
  lower: Vec3
}

/** Part of `vector` at a right angle to `axis`. */
function sideways(vector: Vec3, axis: Vec3): Vec3 {
  return subVec(vector, scaleVec(axis, dotVec(vector, axis)))
}

/** Below this a limb counts as straight, about five degrees of bend. */
const STRAIGHT = 0.08

/** Side the elbow or knee sticks out to now. */
function bentTo(params: SolveLimbParams): Vec3 {
  const { upperLength, lowerLength, bend } = params
  const upper = unitVec(params.upper)
  const reach = addVec(scaleVec(upper, upperLength), scaleVec(unitVec(params.lower), lowerLength))
  const side = sideways(upper, unitVec(reach))

  if (lengthVec(side) < STRAIGHT) {
    return bend
  }

  return unitVec(side)
}

/** Bends a two-bone limb so its end reaches the target, or points at one out of reach. */
export function solveLimb(params: SolveLimbParams): SolvedLimb {
  const { root, target, upperLength, lowerLength, bend } = params
  const reach = subVec(target, root)
  const axis = unitVec(reach)

  const distance = clamp(
    lengthVec(reach),
    Math.abs(upperLength - lowerLength) + 0.01,
    upperLength + lowerLength - 0.001,
  )

  let side = sideways(bentTo(params), axis)

  if (lengthVec(side) < STRAIGHT) {
    side = sideways(bend, axis)
  }

  const cos = clamp(
    (upperLength ** 2 + distance ** 2 - lowerLength ** 2) / (2 * upperLength * distance),
    -1,
    1,
  )

  const upperTo = addVec(
    scaleVec(axis, cos * upperLength),
    scaleVec(unitVec(side), Math.sqrt(1 - cos * cos) * upperLength),
  )

  return { upper: unitVec(upperTo), lower: unitVec(subVec(scaleVec(axis, distance), upperTo)) }
}
