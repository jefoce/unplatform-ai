import { clamp, isNil } from 'lodash-es'

import type { ClipTime } from './clip'
import { segmentOf } from './key-track'
import { type ClipMoment, isMoving, keyedTransform, positionAt, segmentAt } from './object-motion'
import { curveLength, groundDistance } from './object-path'
import type { SceneObject } from './scene-object'
import type { MovedSoFar } from './shapes'

const curveLengths = new WeakMap<SceneObject, readonly number[]>()

/** Meters on the ground of every leg, in the order of the keys. The first one is 0. */
function legLengths(object: SceneObject): readonly number[] {
  const known = curveLengths.get(object)

  if (known) {
    return known
  }

  const lengths = object.keys.map((key, index) => {
    const previous = object.keys[index - 1]

    if (!previous) {
      return 0
    }

    if (object.isCurved === true && isNil(key.way)) {
      return curveLength(object, { from: previous.at, at: key.at })
    }

    return groundDistance(previous.position, key.position)
  })

  curveLengths.set(object, lengths)

  return lengths
}

/** Meters of the leg an object is on, up to this moment. */
function partOfLeg(object: SceneObject, time: ClipTime): number {
  const { from, to, share } = segmentAt(object, time.at)

  if (!isNil(to.way)) {
    return groundDistance(from.position, positionAt(object, time))
  }

  if (object.isCurved === true) {
    return curveLength(object, { from: from.at, at: time.at })
  }

  return groundDistance(from.position, to.position) * share
}

/** Meters covered on the ground up to `at`, divided by the size, so big animals take big steps. */
export function movedSoFar(object: SceneObject, moment: ClipMoment): MovedSoFar {
  const { at, seconds } = moment
  const { from, to } = segmentOf(object.keys, at)
  let travel = partOfLeg(object, moment)

  for (const [index, length] of legLengths(object).entries()) {
    if ((object.keys[index]?.at ?? 1) <= from.at) {
      travel += length
    }
  }

  const size = Math.max(0.01, to.scale[2])

  return { travel: travel / size, time: seconds }
}

const SPEED_WINDOW_SECONDS = 0.15

/** Meters per second on the ground around this moment, for the size of the object. */
export function speedAt(object: SceneObject, moment: ClipMoment): number {
  const { at, clipSeconds } = moment

  if (!isMoving(object)) {
    return 0
  }

  const reach = SPEED_WINDOW_SECONDS / clipSeconds
  const before = clamp(at - reach, 0, 1)
  const after = clamp(at + reach, 0, 1)

  const meters = groundDistance(
    positionAt(object, { at: before, clipSeconds }),
    positionAt(object, { at: after, clipSeconds }),
  )

  const size = Math.max(0.01, keyedTransform(object, moment).scale[2])

  return meters / size / ((after - before) * clipSeconds)
}
