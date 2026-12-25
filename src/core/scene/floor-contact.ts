import { isEmpty, isNil } from 'lodash-es'

import { bodyReach } from './body-reach'
import type { Vec3 } from './camera-moves'
import { libraryItem } from './library'
import type { ObjectTransform, SceneObject } from './scene-object'
import { partReach, seenFrom } from './shape-reach'

const DOWN: Vec3 = [0, -1, 0]

function reachOf(object: SceneObject, way: Vec3): number {
  const { body, itemId } = object

  if (body) {
    return Math.max(
      ...body.poseKeys.map(({ pose }) => {
        return bodyReach({ pose, way, build: body.build })
      }),
    )
  }

  const parts = libraryItem(itemId)?.parts ?? []

  if (isEmpty(parts)) {
    return 0
  }

  return Math.max(
    ...parts.map((part) => {
      return partReach(part, way)
    }),
  )
}

/** Height of the lowest point of an object in a given place. Below the floor it is negative. */
export function lowestPoint(object: SceneObject, transform: ObjectTransform): number {
  const { position, turnDeg, scale } = transform
  const [x, y, z] = seenFrom(turnDeg, DOWN)

  return position[1] - reachOf(object, [x * scale[0], y * scale[1], z * scale[2]])
}

/** Closer than this to the floor counts as standing on it, in meters. */
export const RESTING = 0.005

/** After a change of its shape an object stays on the floor, and none of it goes under. */
export function keptOnFloor(before: SceneObject, after: SceneObject): SceneObject {
  return {
    ...after,
    keys: after.keys.map((key, index) => {
      const was = before.keys[index]
      const low = lowestPoint(after, key)
      const isResting = !isNil(was) && Math.abs(lowestPoint(before, was)) < RESTING

      if (low >= 0 && !isResting) {
        return key
      }

      const [x, y, z] = key.position

      return { ...key, position: [x, y - low, z] }
    }),
  }
}

/** Raises every place of an object that is under the floor. The same object when none is. */
export function aboveFloor(object: SceneObject): SceneObject {
  const lows = object.keys.map((key) => {
    return lowestPoint(object, key)
  })

  if (Math.min(...lows) >= 0) {
    return object
  }

  return {
    ...object,
    keys: object.keys.map((key, index) => {
      const [x, y, z] = key.position

      return { ...key, position: [x, y - Math.min(0, lows[index] ?? 0), z] }
    }),
  }
}
