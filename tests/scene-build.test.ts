import fs from 'node:fs'
import path from 'node:path'

import { type Mesh, SkinnedMesh, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { beforeAll, describe, expect, it } from 'vitest'

import {
  type BodyBuild,
  BUILD_PRESETS,
  buildShares,
  grownBy,
  withBuild,
} from '../src/core/scene/body-build'
import { armDepth, restingArms } from '../src/core/scene/body-contact'
import { floorRaise } from '../src/core/scene/body-reach'
import { BUILD_PARTS } from '../src/core/scene/build-parts'
import { STANDING } from '../src/core/scene/pose-builder'
import { POSE_PRESETS, posePreset } from '../src/core/scene/pose-presets'
import { BodyShapes } from '../src/features/scene/body-shapes'
import { Character } from '../src/features/scene/character'
import { giveShapes } from '../src/features/scene/shaped-body'

const HEAVY: BodyBuild = { whole: { fat: 1, muscle: 0 } }
const MIXED: BodyBuild = { arms: { fat: 0, muscle: 1 }, legs: { fat: -1, muscle: 0 } }

function readPublic(name: string): ArrayBuffer {
  const file = fs.readFileSync(path.join(process.cwd(), 'public/scene', name))

  return file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength)
}

let character: Character
let average: Vector3[]

/** Points of the body without the head, at rest. */
function points(): Vector3[] {
  const found: Vector3[] = []

  character.root.traverse((node) => {
    if (node instanceof SkinnedMesh && !(node as Mesh).morphTargetDictionary) {
      const places = node.geometry.getAttribute('position')

      for (let index = 0; index < places.count; index += 1) {
        found.push(new Vector3().fromBufferAttribute(places, index))
      }
    }
  })

  return found
}

/** Points of the skin of the head, at rest and without expression. */
function headPoints(): Vector3[] {
  const found: Vector3[] = []

  character.root.traverse((node) => {
    if (node instanceof SkinnedMesh && node.geometry.getAttribute('position').count === 14_177) {
      const places = node.geometry.getAttribute('position')

      for (let index = 0; index < places.count; index += 1) {
        found.push(new Vector3().fromBufferAttribute(places, index))
      }
    }
  })

  return found
}

/** Width of the body at a height, in meters. */
function widthAt(height: number, reach: number): number {
  const level = points().filter((point) => {
    return Math.abs(point.y - height) < 0.02 && Math.abs(point.x) < reach
  })

  const sides = level.map((point) => {
    return point.x
  })

  return Math.max(...sides) - Math.min(...sides)
}

beforeAll(async () => {
  const { scene } = await new GLTFLoader().parseAsync(readPublic('mannequin.glb'), '')

  giveShapes(scene, new BodyShapes(readPublic('body-shapes.bin')))
  character = new Character(scene)
  average = points()
})

describe('body build', () => {
  it('changes only the part that is set', () => {
    character.setBuild({ legs: { fat: 1, muscle: 0 } })

    const moved = points().map((point, index) => {
      return point.distanceTo(average[index] ?? point)
    })

    const far = average.map((point, index): [number, number] => {
      return [point.y, moved[index] ?? 0]
    })

    const upper = far.filter(([height]) => {
      return height > 1.05
    })

    expect(Math.max(...moved)).toBeGreaterThan(0.02)

    expect(
      Math.max(
        ...upper.map(([, distance]) => {
          return distance
        }),
      ),
    ).toBeLessThan(0.0005)

    character.setBuild(undefined)
    expect(points()).toEqual(average)
  })

  it('makes a heavy person wide and a slim one narrow, and keeps the collar near the neck', () => {
    const waist = widthAt(1.05, 0.25)

    character.setBuild(HEAVY)

    const heavy = widthAt(1.05, 0.25)

    for (const [index, point] of points().entries()) {
      const start = average[index] ?? point

      // The collar goes along with the neck, not further.
      if (start.y > 1.42 && Math.abs(start.x) < 0.085) {
        expect(point.distanceTo(start)).toBeLessThan(0.015)
      }
    }

    character.setBuild({ whole: { fat: -1, muscle: 0 } })
    expect(heavy).toBeGreaterThan(waist * 1.25)
    expect(widthAt(1.05, 0.25)).toBeLessThan(waist * 0.93)
    character.setBuild(undefined)
  })

  it('changes neck and cheeks but never lids and lips, so they still fit the eyes and teeth', () => {
    const plain = headPoints()

    character.setBuild({ neck: { fat: 1, muscle: 0 }, face: { fat: 1, muscle: 0 } })

    const moves = headPoints().map((point, index) => {
      return point.distanceTo(plain[index] ?? point)
    })

    const mostNear = (center: Vector3, reach: number): number => {
      return Math.max(
        ...moves.filter((_, index) => {
          return (plain[index]?.distanceTo(center) ?? 1) < reach
        }),
      )
    }

    expect(mostNear(new Vector3(0.0288, 1.5594, 0.1124), 0.016)).toBeLessThan(0.0005)
    expect(mostNear(new Vector3(0, 1.494, 0.135), 0.018)).toBeLessThan(0.0005)
    expect(mostNear(new Vector3(0.05, 1.517, 0.09), 0.02)).toBeGreaterThan(0.002)
    expect(mostNear(new Vector3(0, 1.44, 0.07), 0.03)).toBeGreaterThan(0.004)
    character.setBuild(undefined)
    expect(headPoints()).toEqual(plain)
  })

  it('adds a part on top of the whole body and never goes past the end', () => {
    const shares = buildShares({ whole: { fat: 0.8, muscle: 0 }, legs: { fat: -0.8, muscle: 0 } })

    expect(shares.legs[0]).toBeCloseTo(0)
    expect(shares.belly[0]).toBeCloseTo(0.8)

    expect(buildShares({ whole: { fat: 1, muscle: 1 }, arms: { fat: 1, muscle: 1 } }).arms).toEqual(
      [1, 0, 1, 0],
    )
  })

  it('forgets parts that are average again, so an old scene keeps its hash', () => {
    const build = withBuild(undefined, { arms: { fat: 0.5, muscle: 0 } })

    expect(build).toEqual({ arms: { fat: 0.5, muscle: 0 } })
    expect(withBuild(build, { arms: { fat: 0, muscle: 0 } })).toBeUndefined()
  })
})

describe('a body of any build', () => {
  const builds = [
    HEAVY,
    MIXED,
    ...BUILD_PRESETS.map((preset) => {
      return preset.build
    }),
  ]

  it('keeps arms and hands on the skin in every ready pose', () => {
    for (const build of builds) {
      for (const { id, pose } of POSE_PRESETS) {
        expect(armDepth(restingArms(pose, build), build), id).toBeLessThan(0.012)
      }
    }
  })

  it('moves the arms of a heavy person out of the belly', () => {
    const hips = posePreset('hands-on-hips').pose

    expect(armDepth(hips, HEAVY)).toBeGreaterThan(0.015)
    expect(restingArms(hips, HEAVY)).not.toBe(hips)
  })

  it('lies on a thicker body', () => {
    const { pose } = posePreset('lie-back')

    expect(floorRaise(pose, HEAVY)).toBeGreaterThan(floorRaise(pose) + 0.01)
    expect(floorRaise(STANDING, HEAVY)).toBeCloseTo(floorRaise(STANDING), 2)
  })

  it('grows about as much as the mesh does', () => {
    const waist = widthAt(1.04, 0.25)

    for (const part of BUILD_PARTS) {
      character.setBuild({ [part]: { fat: 1, muscle: 0 } })

      const wider = (widthAt(1.04, 0.25) - waist) / 2

      expect(
        Math.abs(wider - grownBy({ [part]: { fat: 1, muscle: 0 } }, 'waistSide')),
        part,
      ).toBeLessThan(0.012)
    }

    character.setBuild(undefined)
  })
})
