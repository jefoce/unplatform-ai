import { isEqual } from 'lodash-es'

import type { Vec3 } from './camera-moves'
import { type ClipTime, SCENE_CLIP_FPS } from './clip'
import { flightAt, placeInFlight } from './flight'
import { lowestPoint, RESTING } from './floor-contact'
import { type KeySegment, segmentOf } from './key-track'
import { curveLean, pathHeading } from './object-heading'
import { curvedTransform } from './object-path'
import type { ObjectKey, ObjectLoop, ObjectTransform, SceneObject } from './scene-object'

const DEG = 180 / Math.PI
const LOOPS_PER_CLIP = 3
const SWAY_DEG = 12
const BOB_METERS = 0.25

function mixVec([from, to]: [Vec3, Vec3], share: number): Vec3 {
  return [
    from[0] + (to[0] - from[0]) * share,
    from[1] + (to[1] - from[1]) * share,
    from[2] + (to[2] - from[2]) * share,
  ]
}

/** Keys around a moment, with the share eased when the object starts and stops softly. */
export function segmentAt(object: SceneObject, at: number): KeySegment<ObjectKey> {
  const segment = segmentOf(object.keys, at)
  const { share } = segment

  if (object.isSmooth) {
    return { ...segment, share: share * share * (3 - 2 * share) }
  }

  return segment
}

/** Where it is, without its turn and size. */
export function positionAt(object: SceneObject, time: ClipTime): Vec3 {
  const flight = flightAt(object, time)

  if (flight) {
    return placeInFlight(flight).position
  }

  if (object.isCurved === true) {
    return curvedTransform(object, time.at).position
  }

  const { from, to, share } = segmentAt(object, time.at)

  return mixVec([from.position, to.position], share)
}

type LoopEffect = (transform: ObjectTransform, wave: number) => ObjectTransform

const LOOPS: Record<ObjectLoop, LoopEffect> = {
  none: (transform) => {
    return transform
  },
  spin: (transform, wave) => {
    const [x, y, z] = transform.turnDeg

    return { ...transform, turnDeg: [x, y + wave * 360, z] }
  },
  bob: (transform, wave) => {
    const [x, y, z] = transform.position
    const lift = ((1 - Math.cos(wave * Math.PI * 2)) / 2) * BOB_METERS

    return { ...transform, position: [x, y + lift, z] }
  },
  sway: (transform, wave) => {
    const [x, y, z] = transform.turnDeg

    return { ...transform, turnDeg: [x, y, z + Math.sin(wave * Math.PI * 2) * SWAY_DEG] }
  },
}

export function isMoving(object: SceneObject): boolean {
  return object.keys.length > 1
}

/** Turning on the spot keeps the lowest point where it is. Tilting and growing move it. */
function isTilting(from: ObjectTransform, to: ObjectTransform): boolean {
  return (
    from.turnDeg[0] !== to.turnDeg[0] ||
    from.turnDeg[2] !== to.turnDeg[2] ||
    !isEqual(from.scale, to.scale)
  )
}

/** Straight from key to key. */
function straightTransform(segment: KeySegment<ObjectKey>): ObjectTransform {
  const { from, to, share } = segment

  return {
    position: mixVec([from.position, to.position], share),
    turnDeg: mixVec([from.turnDeg, to.turnDeg], share),
    scale: mixVec([from.scale, to.scale], share),
  }
}

/** Place, turn and size from the keys alone. Editing works on this. */
export function keyedTransform(object: SceneObject, time: ClipTime): ObjectTransform {
  const segment = segmentAt(object, time.at)
  const { from, to, share } = segment
  const flight = flightAt(object, time)

  if (flight) {
    const place = placeInFlight(flight)

    return { ...straightTransform({ from, to, share: place.share }), position: place.position }
  }

  let transform = straightTransform(segment)

  if (object.isCurved === true && isMoving(object)) {
    transform = curvedTransform(object, time.at)
  }

  if (share === 0 || share === 1 || !isTilting(from, to)) {
    return transform
  }

  const lows = [from, to].map((key) => {
    return Math.abs(lowestPoint(object, key))
  })

  // What lies on the floor before and after a fall or a roll stays on it in between.
  if (Math.max(...lows) < RESTING) {
    const [x, y, z] = transform.position

    transform.position = [x, y - lowestPoint(object, transform), z]
  }

  return transform
}

/** Half the way between the feet: leaning lowers the inner one. */
const HALF_STANCE = 0.1

/** What the camera sees: keys, heading and loop together. */
export function transformAt(object: SceneObject, time: ClipTime): ObjectTransform {
  const transform = keyedTransform(object, time)

  if (object.isFacingPath && isMoving(object)) {
    const [x, y, z] = transform.turnDeg

    const path = {
      object,
      time,
      placeAt: (at: number) => {
        return positionAt(object, { ...time, at })
      },
    }

    const heading = pathHeading(path) ?? y

    transform.turnDeg = [x, heading, z]

    if (object.body && object.isCurved === true && !flightAt(object, time)) {
      const lean = curveLean(path, heading)
      const [left, height, front] = transform.position
      const sunk = Math.sin(Math.abs(lean) / DEG) * HALF_STANCE * transform.scale[1]

      transform.turnDeg = [x, heading, z - lean]
      transform.position = [left, height + sunk, front]
    }
  }

  return LOOPS[object.loop](transform, time.at * LOOPS_PER_CLIP)
}

export interface ClipMoment extends ClipTime {
  seconds: number
}

/**
 * One moment of a clip. The last frame of a clip is shown one frame before its end,
 * so preview, single pictures and saved clips all count to that frame.
 */
export function clipMoment(at: number, seconds: number): ClipMoment {
  const clipSeconds = seconds - 1 / SCENE_CLIP_FPS

  return { at, clipSeconds, seconds: at * clipSeconds }
}
