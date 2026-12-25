import { describe, expect, it } from 'vitest'

import { cameraAt, type Vec3 } from '../src/core/scene/camera-moves'
import { CLIP_START, START_FORMAT } from '../src/core/scene/clip'
import { keyAt } from '../src/core/scene/key-track'
import { LIBRARY, MANNEQUIN_ID } from '../src/core/scene/library'
import {
  addKey,
  moveAhead,
  placeObject,
  removeKey,
  stopMoving,
} from '../src/core/scene/object-edits'
import { keyedTransform, transformAt } from '../src/core/scene/object-motion'
import { movedSoFar } from '../src/core/scene/object-travel'
import { framingAt, framingOn, SceneDocumentSchema } from '../src/core/scene/scene-document'
import { originTransform, type SceneObject } from '../src/core/scene/scene-object'
import { SCENE_TEMPLATES } from '../src/core/scene/scene-templates'
import { jointAngle, type LibraryItem } from '../src/core/scene/shapes'

function still(change: Partial<SceneObject> = {}): SceneObject {
  return {
    id: 'a',
    itemId: 'car',
    color: 'grey',
    keys: [{ at: 0, ...originTransform([0, 0, 0]) }],
    isSmooth: false,
    isFacingPath: true,
    loop: 'none',
    ...change,
  }
}

function moving(...points: Vec3[]): SceneObject {
  return still({
    keys: points.map((position, index) => {
      return { at: index / (points.length - 1), ...originTransform(position) }
    }),
  })
}

const ITEMS = LIBRARY.flatMap((group) => {
  return group.items
})

function lowestPoint(item: LibraryItem): number {
  return Math.min(
    ...item.parts.map((part) => {
      return part.at[1] - Math.hypot(...part.size) / 2
    }),
  )
}

describe('object library', () => {
  it('has at least five items in every group but people, and no repeated id', () => {
    const ids = ITEMS.map((item) => {
      return item.id
    })

    expect(new Set(ids).size).toBe(ids.length)

    for (const group of LIBRARY) {
      expect(group.items.length, group.id).toBeGreaterThanOrEqual(group.id === 'people' ? 2 : 5)
    }
  })

  it('builds every item from parts with a real size, close to the floor', () => {
    for (const item of ITEMS) {
      if (item.id === MANNEQUIN_ID) {
        continue
      }

      expect(item.parts.length, item.id).toBeGreaterThan(0)
      expect(lowestPoint(item), item.id).toBeLessThan(0.35)

      for (const part of item.parts) {
        expect(Math.min(...part.size), item.id).toBeGreaterThan(0)
      }
    }
  })

  it('swings legs only while moving and rolls wheels one turn per circumference', () => {
    const leg = { pivot: [0, 1, 0] as Vec3, axis: 'x', drive: 'travel', cycle: 2 } as const

    expect(
      jointAngle({ ...leg, kind: 'swing', deg: 30, phase: 0.25 }, { travel: 0, time: 3 }),
    ).toBe(0)

    expect(jointAngle({ ...leg, kind: 'swing', deg: 30 }, { travel: 0.5, time: 0 })).toBeCloseTo(30)
    expect(jointAngle({ ...leg, kind: 'spin' }, { travel: 2, time: 0 })).toBeCloseTo(360)
  })
})

describe('object movement', () => {
  it('moves through its keys at the right time', () => {
    const object = moving([0, 0, 0], [4, 0, 0], [4, 0, 4])

    expect(keyedTransform(object, { at: 0, clipSeconds: 5 }).position).toEqual([0, 0, 0])
    expect(keyedTransform(object, { at: 0.25, clipSeconds: 5 }).position).toEqual([2, 0, 0])
    expect(keyedTransform(object, { at: 0.5, clipSeconds: 5 }).position).toEqual([4, 0, 0])
    expect(keyedTransform(object, { at: 1, clipSeconds: 5 }).position).toEqual([4, 0, 4])
  })

  it('turns toward the path, also at both ends', () => {
    const object = moving([0, 0, 0], [5, 0, 0])

    for (const at of [0, 0.5, 1]) {
      expect(transformAt(object, { at, clipSeconds: 5 }).turnDeg[1]).toBeCloseTo(90)
    }

    expect(
      transformAt({ ...object, isFacingPath: false }, { at: 0.5, clipSeconds: 5 }).turnDeg[1],
    ).toBe(0)
  })

  it('counts meters on the ground, in steps of the object size', () => {
    const object = moving([0, 0, 0], [4, 0, 0], [4, 0, 4])

    const big = still({
      keys: object.keys.map((key) => {
        return { ...key, scale: [2, 2, 2] as Vec3 }
      }),
    })

    expect(movedSoFar(object, { at: 0.75, seconds: 1, clipSeconds: 5 }).travel).toBeCloseTo(6)
    expect(movedSoFar(object, { at: 1, seconds: 1, clipSeconds: 5 }).travel).toBeCloseTo(8)
    expect(movedSoFar(big, { at: 1, seconds: 1, clipSeconds: 5 }).travel).toBeCloseTo(4)
  })

  it('bounces from the floor up and never below it', () => {
    const object = still({ loop: 'bob' })

    for (let step = 0; step <= 40; step += 1) {
      expect(
        transformAt(object, { at: step / 40, clipSeconds: 5 }).position[1],
      ).toBeGreaterThanOrEqual(0)
    }
  })
})

describe('object editing', () => {
  it('moves a still object for the whole clip and keys a moving one', () => {
    const transform = originTransform([1, 0, 1])

    expect(placeObject({ object: still(), at: 0.5, transform }).keys).toEqual([
      { at: 0, ...transform },
    ])

    const keyed = placeObject({ object: moving([0, 0, 0], [4, 0, 0]), at: 0.5, transform })

    expect(keyed.keys).toHaveLength(3)
    expect(keyed.keys[1]).toEqual({ at: 0.5, ...transform })
  })

  it('adds and removes a key without changing the path, and keeps the last key', () => {
    const object = moving([0, 0, 0], [4, 0, 0])
    const added = addKey(object, { at: 0.5, clipSeconds: 5 })

    expect(keyAt(added.keys, 0.5)?.position).toEqual([2, 0, 0])
    expect(removeKey(added, 0.5)).toEqual(object)
    expect(removeKey(still(), 0).keys).toHaveLength(1)
  })

  it('goes ahead in the direction it faces and stops again', () => {
    const turned = still({ keys: [{ at: 0, ...originTransform([0, 0, 0]), turnDeg: [0, 90, 0] }] })
    const gone = moveAhead(turned, 5)

    expect(gone.keys[1]?.position[0]).toBeCloseTo(5)
    expect(gone.keys[1]?.position[2]).toBeCloseTo(0)
    expect(stopMoving(gone).keys).toEqual(turned.keys)
  })
})

describe('scene document', () => {
  it('reads every starter scene, with known items and unique ids', () => {
    const known = new Set(
      ITEMS.map((item) => {
        return item.id
      }),
    )

    const move = { kind: 'static', amount: 0, ease: 'linear', shake: 0 }

    for (const { framing, objects, id } of SCENE_TEMPLATES) {
      const copy: unknown = JSON.parse(
        JSON.stringify({ format: START_FORMAT, framing, move, objects }),
      )

      expect(SceneDocumentSchema.safeParse(copy).success, id).toBe(true)

      expect(
        new Set(
          objects.map((object) => {
            return object.id
          }),
        ).size,
      ).toBe(objects.length)

      for (const object of objects) {
        expect(known.has(object.itemId), object.itemId).toBe(true)
      }
    }
  })

  it('keeps the followed object in the middle of the view', () => {
    const object = moving([0, 0, 0], [6, 0, 0])

    const framing = {
      target: [0, 1, 0] as Vec3,
      distance: 4,
      azimuthDeg: 0,
      elevationDeg: 0,
      fovDeg: 30,
    }

    const move = { kind: 'static', amount: 0, ease: 'linear', shake: 0 } as const

    const document = {
      look: 'clay' as const,
      light: 'day' as const,
      format: START_FORMAT,
      framing,
      move,
      objects: [object],
      followId: 'a',
    }

    const state = cameraAt({ framing: framingAt(document, 0.5), move, progress: 0.5, seconds: 0 })

    expect(state.target).toEqual([3, 1, 0])
    expect(state.position[0]).toBeCloseTo(3)
  })

  it('frames a character where it stands and from its front', () => {
    const object = still({ keys: [{ at: 0, ...originTransform([2, 0, 3]), turnDeg: [0, 40, 0] }] })

    const face = {
      target: [0, 1.5, 0] as Vec3,
      distance: 1.4,
      azimuthDeg: 0,
      elevationDeg: 2,
      fovDeg: 30,
    }

    expect(framingOn({ framing: face, object, time: CLIP_START })).toMatchObject({
      target: [2, 1.5, 3],
      azimuthDeg: 40,
    })
  })
})
