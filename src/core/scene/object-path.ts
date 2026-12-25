import { clamp, isNil } from 'lodash-es'

import type { Vec3 } from './camera-moves'
import { curveAt, type KeySegment, segmentOf } from './key-track'
import type { ObjectKey, ObjectTransform, SceneObject } from './scene-object'

/** A turn this wide or wider slows the object down. At a full turn back it stops for a moment. */
const TURN_ROOM = 1.5

const STILL = 0.0001

/** Way on the ground per clip, from the start of the leg to its end. */
type Pace = [x: number, z: number]

const NO_PACE: Pace = [0, 0]

export function groundDistance(from: Vec3, to: Vec3): number {
  return Math.hypot(to[0] - from[0], to[2] - from[2])
}

function paceOf(from: ObjectKey | undefined, to: ObjectKey | undefined): Pace {
  if (!from || !to || to.at <= from.at) {
    return NO_PACE
  }

  const span = to.at - from.at

  return [(to.position[0] - from.position[0]) / span, (to.position[2] - from.position[2]) / span]
}

/** Pace while passing a key: between both legs, and slower the sharper the turn. */
function passing(before: Pace, after: Pace): Pace {
  const come = Math.hypot(...before)
  const go = Math.hypot(...after)

  if (come < STILL || go < STILL) {
    return NO_PACE
  }

  const x = (before[0] / come + after[0] / go) / 2
  const z = (before[1] / come + after[1] / go) / 2
  const straight = Math.hypot(x, z)

  if (straight < STILL) {
    return NO_PACE
  }

  const speed = ((2 * come * go) / (come + go)) * Math.min(1, straight * TURN_ROOM)

  return [(x / straight) * speed, (z / straight) * speed]
}

interface PaceAtParams {
  object: SceneObject
  index: number

  /** Pace of the leg that is being walked, for the ends of the path. */
  own: Pace
}

function paceAt(params: PaceAtParams): Pace {
  const { object, index, own } = params
  const { keys, isSmooth } = object
  const [previous, key, next] = [keys[index - 1], keys[index], keys[index + 1]]

  if (!previous || !next) {
    const atEnd = isSmooth ? NO_PACE : own

    return atEnd
  }

  // Next to a jump or a throw the object keeps its pace, so it runs into it.
  if (!isNil(key?.way) || !isNil(next.way)) {
    return own
  }

  return passing(paceOf(previous, key), paceOf(key, next))
}

type NumberKey = [at: number, values: number[]]

function numbersOf(key: ObjectKey): NumberKey {
  return [key.at, [key.position[1], ...key.turnDeg, ...key.scale]]
}

/** Goes on past an end at the same pace, so the object does not slow down there. */
function beyond([end, inside]: [NumberKey, NumberKey]): NumberKey {
  return [
    end[0] * 2 - inside[0],
    end[1].map((value, index) => {
      return value * 2 - (inside[1][index] ?? value)
    }),
  ]
}

/** Every number smooth through its keys, without going past any of them. */
function numbersAt(object: SceneObject, at: number): number[] {
  const keys = object.keys.map(numbersOf)
  const [first, second] = keys
  const [beforeLast, last] = keys.slice(-2)

  if (object.isSmooth || !first || !second || !beforeLast || !last) {
    return curveAt({ keys, at })
  }

  return curveAt({
    at: clamp(at, first[0], last[0]),
    keys: [beyond([first, second]), ...keys, beyond([last, beforeLast])],
  })
}

/** Place, turn and size on one smooth path through all keys. */
export function curvedTransform(object: SceneObject, at: number): ObjectTransform {
  const { from, to, share: t }: KeySegment<ObjectKey> = segmentOf(object.keys, at)
  const [y = 0, bend = 0, turn = 0, lean = 0, wide = 1, high = 1, deep = 1] = numbersAt(object, at)
  const own = paceOf(from, to)
  const index = object.keys.indexOf(to)
  const leave = paceAt({ object, index: index - 1, own })
  const arrive = paceAt({ object, index, own })
  const span = to.at - from.at
  const rise = t * t * (3 - 2 * t)

  const outward = t * (1 - t) * (1 - t) * span
  const inward = t * t * (1 - t) * span
  const [x0, , z0] = from.position
  const [x1, , z1] = to.position

  return {
    position: [
      x0 + (x1 - x0) * rise + leave[0] * outward - arrive[0] * inward,
      y,
      z0 + (z1 - z0) * rise + leave[1] * outward - arrive[1] * inward,
    ],
    turnDeg: [bend, turn, lean],
    scale: [wide, high, deep],
  }
}

const LENGTH_STEPS = 16

interface PartOfLeg {
  from: number
  at: number
}

/** Meters on the ground along a curve, from the start of a leg up to `at`. */
export function curveLength(object: SceneObject, leg: PartOfLeg): number {
  const { from, at } = leg
  let meters = 0
  let last = curvedTransform(object, from + 1e-7).position

  for (let step = 1; step <= LENGTH_STEPS; step += 1) {
    const next = curvedTransform(object, from + ((at - from) * step) / LENGTH_STEPS).position

    meters += groundDistance(last, next)
    last = next
  }

  return meters
}
