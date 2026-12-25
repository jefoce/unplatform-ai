import { isNil } from 'lodash-es'

import type { Vec3 } from './camera-moves'
import { CLIP_START, type ClipTime } from './clip'
import { editTrack, keyAt, segmentOf, withKey, withoutKey } from './key-track'
import { keyedTransform } from './object-motion'
import {
  type FlightKind,
  limitTransform,
  type ObjectKey,
  type ObjectTransform,
  type SceneObject,
} from './scene-object'
import { subVec } from './vector'

/** A key at a moment. Whoever is in the air there also gets there through the air. */
function keyHere(object: SceneObject, key: ObjectKey): ObjectKey {
  const way = (keyAt(object.keys, key.at) ?? segmentOf(object.keys, key.at).to).way

  if (isNil(way) || object.keys.length < 2 || key.at > (object.keys.at(-1)?.at ?? 0)) {
    return key
  }

  return { ...key, way }
}

/** Pins the object at this moment, exactly where it is now. */
export function addKey(object: SceneObject, time: ClipTime): SceneObject {
  const key = keyHere(object, {
    at: time.at,
    ...limitTransform(keyedTransform(object, time)),
  })

  return { ...object, keys: withKey(object.keys, key) }
}

/** Removes the key at this moment. The last key always stays. */
export function removeKey(object: SceneObject, at: number): SceneObject {
  return { ...object, keys: withoutKey(object.keys, at) }
}

interface MoveObjectParams {
  object: SceneObject
  at: number
  transform: ObjectTransform
}

/**
 * Places an object. A still object changes for the whole clip, a moving one
 * gets a key at this moment.
 */
export function placeObject(params: MoveObjectParams): SceneObject {
  const { object, at, transform } = params
  const key = keyHere(object, { at, ...limitTransform(transform) })

  return { ...object, keys: editTrack(object.keys, key) }
}

const DEG = Math.PI / 180

/** Where an object is at the start of the clip. */
function startOf(object: SceneObject): ObjectTransform {
  return keyedTransform(object, CLIP_START)
}

/** Ready movement: from where it stands to `meters` ahead over the whole clip. */
export function moveAhead(object: SceneObject, meters: number): SceneObject {
  const start = startOf(object)
  const heading = start.turnDeg[1] * DEG
  const [x, y, z] = start.position
  const end: Vec3 = [x + Math.sin(heading) * meters, y, z + Math.cos(heading) * meters]

  return {
    ...object,
    keys: [
      { at: 0, ...start },
      { at: 1, ...limitTransform({ ...start, position: end }) },
    ],
  }
}

interface FlightSize {
  meters: number
  seconds: number
}

interface FlightAheadParams {
  object: SceneObject
  way: FlightKind
  clipSeconds: number
}

/** How far each kind goes and how long it takes, for a first try that looks right. */
const FLIGHTS_AHEAD: Record<FlightKind, FlightSize> = {
  jump: { meters: 1.6, seconds: 1.7 },
  throw: { meters: 5, seconds: 1.2 },
  drop: { meters: 0, seconds: 3 },
}

const DROP_HEIGHT = 2

/** Less than this is no fall. */
const LEAST_DROP = 0.1

/**
 * Ready movement through the air: a jump, a throw, or a fall to where the object stands.
 * Null when it already is as high as a scene goes, so nothing can fall there.
 */
export function flyAhead(params: FlightAheadParams): SceneObject | null {
  const { object, way, clipSeconds } = params
  const { meters, seconds } = FLIGHTS_AHEAD[way]
  const [start, end] = moveAhead(object, meters).keys as [ObjectKey, ObjectKey]
  const [x, y, z] = start.position

  if (way === 'drop') {
    const raised = limitTransform({ ...start, position: [x, y + DROP_HEIGHT, z] })

    if (raised.position[1] - y < LEAST_DROP) {
      return null
    }

    start.position = raised.position
  }

  return { ...object, keys: [start, { ...end, way, at: Math.min(1, seconds / clipSeconds) }] }
}

/** Changes how an object gets to its next key. */
export function setWay(object: SceneObject, change: WayChange): SceneObject {
  const { at, way } = change
  const { to } = segmentOf(object.keys, at)

  return {
    ...object,
    keys: object.keys.map((key) => {
      if (key !== to) {
        return key
      }

      const { way: _before, ...rest } = key

      if (isNil(way)) {
        return rest
      }

      return { ...rest, way }
    }),
  }
}

interface WayChange {
  at: number

  /** Null goes along the ground. */
  way: FlightKind | null
}

/** Drops every key but the first, so the object stands still. */
export function stopMoving(object: SceneObject): SceneObject {
  return { ...object, keys: object.keys.slice(0, 1), loop: 'none' }
}

function turnedBy(turn: Vec3, previous: Vec3): number {
  const [x, y, z] = subVec(turn, previous)

  return Math.abs(x) + Math.abs(y) + Math.abs(z)
}

function closestTurn(deg: number, previous: number): number {
  return deg + Math.round((previous - deg) / 360) * 360
}

/**
 * Rings report a turn past 90 degrees flipped, as 180, 60, 180 for a plain 120.
 * Of all numbers for the same turn this picks the ones closest to the last turn,
 * so the heading stays readable and never spins the long way between two keys.
 */
export function steadyTurn(turnDeg: Vec3, previous: Vec3): Vec3 {
  const [x, y, z] = turnDeg

  const [plain, flipped] = [turnDeg, [x + 180, 180 - y, z + 180] as Vec3].map((turn): Vec3 => {
    return [
      closestTurn(turn[0], previous[0]),
      closestTurn(turn[1], previous[1]),
      closestTurn(turn[2], previous[2]),
    ]
  }) as [Vec3, Vec3]

  if (turnedBy(flipped, previous) < turnedBy(plain, previous) - 0.01) {
    return flipped
  }

  return plain
}

interface MoveAlongParams {
  object: SceneObject
  time: ClipTime

  /** The leading object before and after the change. */
  before: ObjectTransform
  after: ObjectTransform
}

/** Moves an object with the one in hand: same way, same turn around it, same growth. */
export function moveAlong(params: MoveAlongParams): SceneObject {
  const { object, time, before, after } = params
  const own = keyedTransform(object, time)
  const turn = after.turnDeg[1] - before.turnDeg[1]
  const angle = turn * DEG

  const grow: Vec3 = [
    after.scale[0] / before.scale[0],
    after.scale[1] / before.scale[1],
    after.scale[2] / before.scale[2],
  ]

  const x = (own.position[0] - before.position[0]) * grow[0]
  const y = (own.position[1] - before.position[1]) * grow[1]
  const z = (own.position[2] - before.position[2]) * grow[2]

  const transform: ObjectTransform = {
    position: [
      after.position[0] + x * Math.cos(angle) + z * Math.sin(angle),
      after.position[1] + y,
      after.position[2] - x * Math.sin(angle) + z * Math.cos(angle),
    ],
    turnDeg: [own.turnDeg[0], own.turnDeg[1] + turn, own.turnDeg[2]],
    scale: [own.scale[0] * grow[0], own.scale[1] * grow[1], own.scale[2] * grow[2]],
  }

  return placeObject({ object, at: time.at, transform })
}

/** A step to the side for a copy, so it does not hide in the original. */
export function shiftObject(object: SceneObject, meters: number): SceneObject {
  return {
    ...object,
    keys: object.keys.map((key) => {
      const [x, y, z] = key.position

      return { ...key, ...limitTransform({ ...key, position: [x + meters, y, z] }) }
    }),
  }
}
