import { range } from 'lodash-es'
import { describe, expect, it } from 'vitest'

import type { Vec3 } from '../src/core/scene/camera-moves'
import { addKey, flyAhead, setWay } from '../src/core/scene/object-edits'
import { clipMoment, keyedTransform, transformAt } from '../src/core/scene/object-motion'
import { movedSoFar } from '../src/core/scene/object-travel'
import { type ObjectKey, type SceneObject, SceneObjectSchema } from '../src/core/scene/scene-object'
import { characterParts } from '../src/core/scene/scene-templates'

const SECONDS = 5
const FRAMES = 120

type Stop = [at: number, position: Vec3, way?: ObjectKey['way']]

function objectOf(stops: readonly Stop[], itemId = 'ball'): SceneObject {
  return {
    ...{ id: 'a', itemId, color: 'grey', isSmooth: false, isCurved: true, isFacingPath: true },
    ...{ loop: 'none', ...characterParts(itemId) },
    keys: stops.map(([at, position, way]) => {
      const key = { at, position, turnDeg: [0, 0, 0] as Vec3, scale: [1, 1, 1] as Vec3 }

      return { ...key, ...(way !== undefined && { way }) }
    }),
  }
}

function placesOf(object: SceneObject): Vec3[] {
  return range(FRAMES + 1).map((frame) => {
    return transformAt(object, clipMoment(frame / FRAMES, SECONDS)).position
  })
}

function speedsOf(places: readonly Vec3[]): number[] {
  return places.slice(1).map((place, index) => {
    const [x, , z] = places[index] ?? place

    return (Math.hypot(place[0] - x, place[2] - z) * FRAMES) / SECONDS
  })
}

describe('a smooth path', () => {
  const corner = objectOf([
    [0, [0, 0, 0]],
    [0.5, [0, 0, 5]],
    [1, [5, 0, 5]],
  ])

  it('goes through every key and never jumps in speed', () => {
    const places = placesOf(corner)
    const speeds = speedsOf(places)

    expect(places[60]?.[0]).toBeCloseTo(0)
    expect(places[60]?.[2]).toBeCloseTo(5)
    expect(Math.min(...speeds)).toBeGreaterThan(1)

    for (const [index, speed] of speeds.slice(1).entries()) {
      expect(Math.abs(speed - (speeds[index] ?? 0))).toBeLessThan(0.15)
    }
  })

  it('turns little by little, also when it goes straight back', () => {
    const back = objectOf([
      [0, [0, 0, 0]],
      [0.5, [0, 0, 5]],
      [1, [0, 0, 0]],
    ])

    for (const object of [corner, back]) {
      const turns = range(FRAMES + 1).map((frame) => {
        return transformAt(object, clipMoment(frame / FRAMES, SECONDS)).turnDeg[1]
      })

      const steps = turns.slice(1).map((turn, index) => {
        return Math.abs(turn - (turns[index] ?? 0))
      })

      expect(Math.max(...steps)).toBeLessThan(30)
    }
  })

  it('stands still between two keys at the same place', () => {
    const waiting = objectOf([
      [0, [0, 0, 0]],
      [0.4, [0, 0, 4]],
      [0.6, [0, 0, 4]],
      [1, [4, 0, 4]],
    ])

    for (const place of placesOf(waiting).slice(49, 72)) {
      expect(place).toEqual([expect.closeTo(0), expect.closeTo(0), expect.closeTo(4)])
    }

    // It looks where it came from, not back to the very first leg.
    const last = objectOf([
      [0, [0, 0, 0]],
      [0.4, [0, 0, 4]],
      [0.7, [4, 0, 4]],
      [1, [4, 0, 4]],
    ])

    expect(transformAt(last, clipMoment(1, SECONDS)).turnDeg[1]).toBeCloseTo(90)
  })

  it('counts the meters along the curve, so the feet match the ground', () => {
    const places = placesOf(corner)

    const meters = speedsOf(places).reduce((sum, speed) => {
      return sum + (speed * SECONDS) / FRAMES
    }, 0)

    expect(movedSoFar(corner, clipMoment(1, SECONDS)).travel).toBeCloseTo(meters, 1)
  })

  it('looks along its last leg while it waits, also in a scene from before', () => {
    const waiting = objectOf([
      [0, [0, 0, 0]],
      [0.33, [1, 0, 0]],
      [0.66, [1, 0, 1]],
      [1, [1, 0, 1]],
    ])

    const time = clipMoment(0.9, SECONDS)

    // It used to turn back to the first leg, 90 degrees away.
    expect(transformAt({ ...waiting, isCurved: undefined }, time).turnDeg[1]).toBeCloseTo(0)
  })

  it('leaves the path of a scene from before exactly as it was', () => {
    const straight = { ...corner, isCurved: undefined }

    expect(keyedTransform(straight, clipMoment(0.25, SECONDS)).position).toEqual([0, 0, 2.5])
    expect(SceneObjectSchema.parse(corner)).toEqual(corner)
  })
})

/** Meters per second squared, from three neighbouring frames. */
function pullAt(places: readonly Vec3[], frame: number): number {
  const [a, b, c] = [places[frame - 1], places[frame], places[frame + 1]] as [Vec3, Vec3, Vec3]
  const step = clipMoment(1 / FRAMES, SECONDS).seconds

  return (a[1] + c[1] - 2 * b[1]) / step ** 2
}

describe('in the air', () => {
  it('throws with real gravity and lands on its key', () => {
    const ball = objectOf([
      [0, [0, 0, 0]],
      [0.24, [0, 0, 5], 'throw'],
    ])

    const places = placesOf(ball)

    expect(pullAt(places, 14)).toBeCloseTo(-9.81, 1)
    expect(places[28]?.[1]).toBeLessThan(0.5)
    expect(places[29]?.[2]).toBeCloseTo(5)
  })

  it('stays on the same arc with a key in the middle', () => {
    const ball = objectOf([
      [0, [0, 0, 0]],
      [0.3, [0, 0, 5], 'throw'],
    ])

    const pinned = addKey(ball, clipMoment(0.12, SECONDS))
    const before = placesOf(ball)

    expect(pinned.keys[1]?.way).toBe('throw')

    for (const [frame, place] of placesOf(pinned).entries()) {
      expect(place[1]).toBeCloseTo(before[frame]?.[1] ?? 0, 5)
    }
  })

  it('falls, bounces lower each time, and comes to rest above the floor', () => {
    const ball = flyAhead({ object: objectOf([[0, [0, 0, 0]]]), way: 'drop', clipSeconds: SECONDS })

    expect(ball).not.toBeNull()

    if (!ball) {
      return
    }

    const heights = placesOf(ball).map(([, y]) => {
      return y
    })

    const tops = heights.filter((y, frame) => {
      return y > (heights[frame - 1] ?? 9) && y >= (heights[frame + 1] ?? 9)
    })

    expect(pullAt(placesOf(ball), 7)).toBeCloseTo(-9.81, 1)
    expect(Math.min(...heights)).toBeGreaterThanOrEqual(-1e-9)
    expect(tops.length).toBeGreaterThan(1)

    expect(tops).toEqual(
      tops.toSorted((a, b) => {
        return b - a
      }),
    )

    expect(heights.at(-1)).toBe(0)
  })

  it('jumps up to a box in any amount of time', () => {
    for (const at of [0.08, 0.2, 0.5, 1]) {
      const person = objectOf(
        [
          [0, [0, 0, 0]],
          [at, [0, 0.8, 1.2], 'jump'],
        ],
        'mannequin',
      )

      const places = placesOf(person)

      expect(places[Math.ceil(at * FRAMES)]?.[1]).toBeCloseTo(0.8)

      expect(
        Math.max(
          ...places.map(([, y]) => {
            return y
          }),
        ),
      ).toBeLessThan(1.7)
    }
  })

  it('can be taken back to the ground', () => {
    const ball = objectOf([
      [0, [0, 0, 0]],
      [1, [0, 0, 5], 'throw'],
    ])

    const moved = setWay(ball, { at: 1, way: null })

    expect(moved.keys[1]).not.toHaveProperty('way')
    expect(setWay(moved, { at: 1, way: 'drop' }).keys[1]?.way).toBe('drop')
  })
})

describe('a drop and a throw at their limits', () => {
  it('drops less near the top of a scene, and not at all at the very top', () => {
    for (const [height, fall] of [
      [498, 2],
      [499, 1],
      [500, null],
    ] as const) {
      const object = objectOf([[0, [0, height, 0]]])
      const dropped = flyAhead({ object, way: 'drop', clipSeconds: SECONDS })

      if (fall === null) {
        expect(dropped).toBeNull()
      } else {
        expect(dropped?.keys[0]?.position[1]).toBe(height + fall)
        expect(SceneObjectSchema.safeParse(dropped).success).toBe(true)
      }
    }
  })

  it('pins a throw above the top of a scene at the top, so it can be saved', () => {
    const ball = objectOf([
      [0, [0, 499, 0]],
      [0.36, [0, 499, 5], 'throw'],
    ])

    const pinned = addKey(ball, clipMoment(0.18, SECONDS))

    expect(keyedTransform(ball, clipMoment(0.18, SECONDS)).position[1]).toBeGreaterThan(501)
    expect(pinned.keys[1]?.position[1]).toBe(500)
    expect(SceneObjectSchema.safeParse(pinned).success).toBe(true)
  })

  it('keeps the turn of a thing that only goes up and down', () => {
    const [key] = objectOf([[0, [0, 0, 0]]]).keys

    for (const isCurved of [true, undefined]) {
      const turned = {
        ...objectOf([], 'car'),
        isCurved,
        keys: key ? [{ ...key, turnDeg: [0, 65, 0] as Vec3 }] : [],
      }

      const dropped = flyAhead({ object: turned, way: 'drop', clipSeconds: SECONDS })

      for (const frame of range(FRAMES + 1)) {
        const time = clipMoment(frame / FRAMES, SECONDS)

        expect(dropped && transformAt(dropped, time).turnDeg[1]).toBeCloseTo(65)
      }
    }
  })
})
