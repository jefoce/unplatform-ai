import { clamp, isEmpty, isNil } from 'lodash-es'

import type { Vec3 } from './camera-moves'
import type { ClipTime } from './clip'
import { GRAVITY } from './flight'
import { groundDistance } from './object-path'
import type { ObjectKey, SceneObject } from './scene-object'

const DEG = 180 / Math.PI
const LOOK_AHEAD = 0.015

type PlaceAt = (at: number) => Vec3

interface HeadingParams {
  object: SceneObject
  time: ClipTime
  placeAt: PlaceAt
}

function headingBetween(from: Vec3, to: Vec3): number {
  return Math.atan2(to[0] - from[0], to[2] - from[2]) * DEG
}

/** Heading along the path in degrees, null while the object stands still. */
function movingHeading(placeAt: PlaceAt, at: number): number | null {
  const before = placeAt(clamp(at - LOOK_AHEAD, 0, 1))
  const after = placeAt(clamp(at + LOOK_AHEAD, 0, 1))

  if (groundDistance(before, after) < 0.0001) {
    return null
  }

  return headingBetween(before, after)
}

interface GroundLeg {
  from: ObjectKey
  to: ObjectKey
}

function legsOf(keys: readonly ObjectKey[]): GroundLeg[] {
  return keys.flatMap((key, index) => {
    const previous = keys[index - 1]

    if (!previous || groundDistance(previous.position, key.position) <= 0.001) {
      return []
    }

    return [{ from: previous, to: key }]
  })
}

/** A stopped object looks along the leg it is on, just finished, or is about to start. */
function restingHeading(legs: readonly GroundLeg[], at: number): number {
  const begun = legs.findLast(({ from }) => {
    return from.at <= at
  })

  const leg = begun ?? legs[0]

  if (!leg) {
    return 0
  }

  return headingBetween(leg.from.position, leg.to.position)
}

/** Nobody turns around in an instant. The turn takes twice this long. */
const TURN_SECONDS = 0.3
const TURN_SAMPLES = 24

/** Null for something that only goes up and down. It has no path to face and keeps its own turn. */
export function pathHeading(params: HeadingParams): number | null {
  const { object, time, placeAt } = params
  const { at, clipSeconds } = time
  const legs = legsOf(object.keys)

  if (isEmpty(legs)) {
    return null
  }

  const headingAt = (moment: number): number => {
    return movingHeading(placeAt, moment) ?? restingHeading(legs, moment)
  }

  if (object.isCurved !== true) {
    return headingAt(at)
  }

  let sum = 0
  let weights = 0
  let last: number | null = null

  for (let step = 0; step <= TURN_SAMPLES; step += 1) {
    const side = (step / TURN_SAMPLES) * 2 - 1
    const weight = 1 - side * side
    let heading = headingAt(clamp(at + (side * TURN_SECONDS) / clipSeconds, 0, 1))

    // Goes on from the last one, so 179 and -179 degrees are next to each other.
    if (!isNil(last)) {
      heading += Math.round((last - heading) / 360) * 360
    }

    last = heading
    sum += heading * weight
    weights += weight
  }

  return sum / weights
}

const LEAN_SECONDS = 0.2
const MOST_LEAN = 10

/** Degrees a person leans into a curve, so the weight stays over the feet. */
export function curveLean(params: HeadingParams, headingDeg: number): number {
  const { time, placeAt } = params
  const reach = LEAN_SECONDS / time.clipSeconds

  if (time.at < reach || time.at > 1 - reach) {
    return 0
  }

  const [before, now, after] = [time.at - reach, time.at, time.at + reach].map(placeAt) as [
    Vec3,
    Vec3,
    Vec3,
  ]

  const heading = headingDeg / DEG
  const x = (before[0] + after[0] - 2 * now[0]) / LEAN_SECONDS ** 2
  const z = (before[2] + after[2] - 2 * now[2]) / LEAN_SECONDS ** 2
  const sideways = x * Math.cos(heading) - z * Math.sin(heading)

  return clamp(Math.atan(sideways / GRAVITY) * DEG, -MOST_LEAN, MOST_LEAN)
}
