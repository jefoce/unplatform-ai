import fs from 'node:fs'
import path from 'node:path'

import { Box3, Matrix4, Quaternion, SkinnedMesh, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'

import type { BodyPose } from '../src/core/scene/body-pose'
import { floorRaise } from '../src/core/scene/body-reach'
import type { Vec3 } from '../src/core/scene/camera-moves'
import { lowestPoint } from '../src/core/scene/floor-contact'
import { LIBRARY, libraryItem, MANNEQUIN_ID } from '../src/core/scene/library'
import { keyedTransform } from '../src/core/scene/object-motion'
import { POSE_PRESETS, posePreset } from '../src/core/scene/pose-presets'
import {
  type ObjectTransform,
  originTransform,
  type SceneObject,
} from '../src/core/scene/scene-object'
import { toggleFloor } from '../src/features/scene/floor-actions'
import { eulerOf, ItemFactory } from '../src/features/scene/item-meshes'
import { Rig } from '../src/features/scene/rig'
import { addItem, poseSelected } from '../src/features/scene/scene-actions'
import { resetSteps, undoScene, useSceneStore } from '../src/features/scene/scene-store'
import { selectAll, selectObject, transformSelected } from '../src/features/scene/selection-actions'

const TURNS: Vec3[] = [
  [0, 0, 0],
  [0, 40, 0],
  [90, 0, 0],
  [-90, 0, 0],
  [0, 0, 90],
  [180, 0, 0],
  [35, 50, -20],
  [-120, 200, 65],
]

const SCALE: Vec3 = [1.3, 0.8, 1.1]

let rig: Rig
let skins: SkinnedMesh[]

beforeAll(async () => {
  const file = fs.readFileSync(path.join(process.cwd(), 'public/scene/mannequin.glb'))
  const bytes = file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength)
  const { scene } = await new GLTFLoader().parseAsync(bytes, '')

  rig = new Rig(scene)
  skins = []

  scene.traverse((node) => {
    if (node instanceof SkinnedMesh) {
      skins.push(node)
    }
  })
})

beforeEach(() => {
  useSceneStore.setState({ ...useSceneStore.getInitialState(), isAboveFloor: false }, true)
  resetSteps()
})

function objects(): SceneObject[] {
  return useSceneStore.getState().document.objects
}

function add(itemId: string): SceneObject {
  addItem(itemId, [0, 0, 0])

  const object = objects().at(-1)

  if (!object) {
    throw new Error('Nothing was added')
  }

  return object
}

function heightOf(object: SceneObject | undefined): number {
  const [key] = object?.keys ?? []

  if (!object || !key) {
    return NaN
  }

  return lowestPoint(object, key)
}

function withPose(person: SceneObject, pose: BodyPose): SceneObject {
  if (!person.body) {
    throw new Error('Not a person')
  }

  return { ...person, body: { ...person.body, poseKeys: [{ at: 0, pose }] } }
}

/** Lowest point of the real skin, with the figure raised as in the scene. */
function skinHeight(pose: BodyPose, turn: Vec3): number {
  rig.solve(pose)

  const raise = floorRaise(pose) + pose.lift
  const place = new Vector3()
  const turned = new Quaternion().setFromEuler(eulerOf(turn))

  let lowest = Number.POSITIVE_INFINITY

  for (const skin of skins) {
    let root = skin.parent

    while (root?.parent) {
      root = root.parent
    }

    root?.updateMatrixWorld(true)

    const count = skin.geometry.getAttribute('position').count

    for (let index = 0; index < count; index += 3) {
      skin.getVertexPosition(index, place).applyMatrix4(skin.matrixWorld)
      place.y += raise
      place.applyQuaternion(turned)
      lowest = Math.min(lowest, place.y)
    }
  }

  return lowest
}

describe('the lowest point of an object', () => {
  it('is the lowest point of the drawn shape, however it is turned and stretched', () => {
    const factory = new ItemFactory()

    for (const { id } of LIBRARY.flatMap((group) => {
      return group.items
    })) {
      const item = libraryItem(id)

      if (!item || id === MANNEQUIN_ID) {
        continue
      }

      const object = add(id)
      const group = factory.build(item, 'grey')

      for (const turnDeg of TURNS) {
        const position: Vec3 = [0, 0.4, 0]

        const matrix = new Matrix4().compose(
          new Vector3(...position),
          new Quaternion().setFromEuler(eulerOf(turnDeg)),
          new Vector3(...SCALE),
        )

        group.matrixAutoUpdate = false
        group.matrix.copy(matrix)
        group.updateMatrixWorld(true)

        const drawn = new Box3().setFromObject(group, true).min.y
        const found = lowestPoint(object, { position, turnDeg, scale: SCALE })
        const label = `${id} ${turnDeg.join()}`

        // Drawn round shapes have flat facets, so they reach a little less far.
        expect(drawn - found, label).toBeGreaterThan(-0.001)
        expect(drawn - found, label).toBeLessThan(0.06)
      }

      useSceneStore.setState(useSceneStore.getInitialState(), true)
    }
  })

  it('follows the real skin of a person, upright and tilted', () => {
    const person = add(MANNEQUIN_ID)

    for (const { id, pose } of POSE_PRESETS) {
      for (const turnDeg of TURNS) {
        const posed = withPose(person, pose)
        const found = lowestPoint(posed, { position: [0, 0, 0], turnDeg, scale: [1, 1, 1] })
        const gap = skinHeight(pose, turnDeg) - found

        // Fingers and thumbs that point sideways reach a little further than the round hand.
        expect(gap, `${id} ${turnDeg.join()}`).toBeGreaterThan(-0.055)
        expect(gap, `${id} ${turnDeg.join()}`).toBeLessThan(0.055)
      }
    }
  })

  it('is the floor for everybody who is not in the air, in any pose', () => {
    const person = add(MANNEQUIN_ID)

    for (const { id, pose } of POSE_PRESETS) {
      const height = heightOf(withPose(person, pose))

      // Pointed toes hang a little lower than the feet of a person in the air.
      const hang = pose.lift > 0 ? 0.03 : 0.0001

      expect(height, id).toBeGreaterThan(pose.lift - hang)
      expect(height, id).toBeLessThan(pose.lift + 0.0001)
    }
  })
})

describe('staying above the floor', () => {
  const sunk = {
    position: [0, -1, 0],
    turnDeg: [0, 0, 0],
    scale: [1, 1, 1],
  } satisfies ObjectTransform

  it('is off until the user wants it', () => {
    const { id } = add(MANNEQUIN_ID)

    selectObject(id)
    transformSelected(sunk)
    expect(heightOf(objects()[0])).toBeCloseTo(-1)
  })

  it('stops a move at the floor and lifts a turned person by just enough', () => {
    const { id } = add(MANNEQUIN_ID)

    toggleFloor()
    selectObject(id)
    transformSelected(sunk)
    expect(heightOf(objects()[0])).toBeCloseTo(0)

    transformSelected({ ...sunk, position: [0, 0, 0], turnDeg: [90, 0, 0] })
    expect(heightOf(objects()[0])).toBeCloseTo(0)

    // Turned back, the person stands again instead of floating.
    const lying = objects()[0]?.keys[0]?.position ?? [0, 0, 0]

    expect(lying[1]).toBeGreaterThan(0.1)
    transformSelected({ ...sunk, position: lying })
    expect(heightOf(objects()[0])).toBeCloseTo(0)

    transformSelected({ ...sunk, position: [0, 2, 0] })
    expect(objects()[0]?.keys[0]?.position[1]).toBe(2)
  })

  it('lifts what is already under the floor when it is switched on, as one undo step', () => {
    const { id } = add('box')

    selectObject(id)
    transformSelected(sunk)
    toggleFloor()
    expect(heightOf(objects()[0])).toBeCloseTo(0)

    undoScene()
    expect(heightOf(objects()[0])).toBeCloseTo(-1)
  })

  it('keeps a lying person on the floor when the pose changes', () => {
    const { id } = add(MANNEQUIN_ID)

    toggleFloor()
    selectObject(id)
    transformSelected({ ...sunk, position: [0, 0, 0], turnDeg: [0, 0, 90] })

    for (const pose of ['t-pose', 'stand', 'sit', 'cheer', 'stand']) {
      poseSelected(posePreset(pose).pose)
      expect(heightOf(objects()[0]), pose).toBeCloseTo(0)
    }
  })

  it('stays on the floor all the way through a fall, and never without a floor at both ends', () => {
    const person = add(MANNEQUIN_ID)
    const start = { at: 0, ...originTransform([0, 0, 0]) }
    const tilted = { at: 1, ...originTransform([1, 0, 0]), turnDeg: [90, 0, 0] as Vec3 }
    const height = -lowestPoint(person, tilted)
    const falling = { ...person, keys: [start, { ...tilted, position: [1, height, 0] as Vec3 }] }
    const flying = { ...person, keys: [start, { ...tilted, position: [1, 3, 0] as Vec3 }] }

    for (let at = 0; at <= 1; at += 0.05) {
      expect(lowestPoint(person, keyedTransform(falling, { at, clipSeconds: 5 }))).toBeCloseTo(0)
      expect(keyedTransform(flying, { at, clipSeconds: 5 }).position[1]).toBeCloseTo(at * 3)
    }
  })

  it('keeps the layout of several objects', () => {
    add('box')

    const { id } = add('box')

    selectObject(id)
    transformSelected({ ...sunk, position: [0, 1, 0] })
    toggleFloor()
    selectAll()
    transformSelected(sunk)

    const [low, high] = objects().map(heightOf)

    expect(low).toBeCloseTo(0)
    expect(high).toBeCloseTo(1)
  })
})
