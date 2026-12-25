import fs from 'node:fs'
import path from 'node:path'

import { range } from 'lodash-es'
import { Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { beforeAll, describe, expect, it } from 'vitest'

import { livingBody, movedBy } from '../src/core/scene/body-at'
import { floorRaise } from '../src/core/scene/body-reach'
import type { Vec3 } from '../src/core/scene/camera-moves'
import { LOOK_AT_CAMERA } from '../src/core/scene/character-body'
import { faceAt } from '../src/core/scene/face-motion'
import { flyAhead } from '../src/core/scene/object-edits'
import { type ClipMoment, clipMoment, transformAt } from '../src/core/scene/object-motion'
import type { SceneDocument } from '../src/core/scene/scene-document'
import type { SceneObject } from '../src/core/scene/scene-object'
import { isLookBehind, lookPlace, shotCameraAt } from '../src/core/scene/shot-camera'
import { EYE, skinFieldOf } from '../src/core/scene/skin-field'
import { warpPoint } from '../src/core/scene/skin-warp'
import { toStill } from '../src/core/scene/still-shot'
import { dotVec, lengthVec, subVec, unitVec } from '../src/core/scene/vector'
import { Character } from '../src/features/scene/character'
import { eulerOf } from '../src/features/scene/item-meshes'
import { documentOf } from './helpers/scene'

const PUPIL: Vec3 = [EYE[0], EYE[1], EYE[2] + 0.0143]

let character: Character

beforeAll(async () => {
  const file = fs.readFileSync(path.join(process.cwd(), 'public/scene/mannequin.glb'))
  const bytes = file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength)
  const { scene } = await new GLTFLoader().parseAsync(bytes, '')

  character = new Character(scene)
})

/** A person who looks at something, with the camera at an angle in degrees around them. */
function sceneAt(azimuthDeg: number, lookAt = LOOK_AT_CAMERA): SceneDocument {
  const scene = documentOf('studio')

  return {
    ...scene,
    move: { kind: 'static', amount: 0, ease: 'linear', shake: 0 },
    framing: { ...scene.framing, azimuthDeg, elevationDeg: 10 },
    objects: scene.objects.map((object) => {
      return object.body ? { ...object, body: { ...object.body, lookAt } } : object
    }),
  }
}

/** Degrees between where the left eye points and the thing it should see. */
function missOf(scene: SceneDocument, at: number): number {
  const moment = clipMoment(at, scene.format.seconds)

  const object = scene.objects.find((item) => {
    return item.body
  })

  if (!object?.body) {
    throw new Error('No person')
  }

  const { body } = object
  const look = lookPlace(scene, { object, moment })
  const { pose, offset, eyes } = livingBody({ object, body, moment, look })
  const field = skinFieldOf(faceAt(body, { ...moment, eyes }))

  character.applyPose(pose)

  const turn = character.rig.turned('head')
  const place = character.rig.place('head')
  const rest = character.rig.restPlace('head')

  const inScene = (point: Vec3): Vec3 => {
    const moved = rest
      .clone()
      .set(...point)
      .sub(rest)
      .applyQuaternion(turn)
      .add(place)

    return [moved.x + offset[0], moved.y + floorRaise(pose) + pose.lift, moved.z + offset[2]]
  }

  const eye = inScene(EYE)
  const pupil = inScene(warpPoint(PUPIL, { field, isSkin: false }))
  const along = dotVec(unitVec(subVec(pupil, eye)), unitVec(subVec(look ?? eye, eye)))

  return (Math.acos(Math.min(1, along)) * 180) / Math.PI
}

/** Two people who look at each other. One of them jumps. */
function facingScene(): SceneDocument {
  const scene = sceneAt(0)
  const [person] = scene.objects
  const [key] = person?.keys ?? []

  if (!person?.body || !key) {
    throw new Error('No person')
  }

  const { body } = person
  const still = { ...person, id: 'watcher', body: { ...body, lookAt: 'jumper' } }

  const facing = {
    ...person,
    id: 'jumper',
    body: { ...body, lookAt: 'watcher' },
    keys: [{ ...key, position: [0.3, 0, 3] as Vec3, turnDeg: [0, 180, 0] as Vec3 }],
  }

  const jumper = flyAhead({ object: facing, way: 'jump', clipSeconds: 5 })

  return { ...scene, objects: jumper ? [still, jumper] : [] }
}

/** Where the eyes of a person are drawn, measured on the real skeleton. */
function drawnEyes(scene: SceneDocument, object: SceneObject, moment: ClipMoment): Vec3 {
  if (!object.body) {
    throw new Error('No person')
  }

  const look = lookPlace(scene, { object, moment })
  const { pose, offset } = livingBody({ object, body: object.body, moment, look })
  const { position, turnDeg } = movedBy(transformAt(object, moment), offset)
  const { root, rig } = character

  character.applyPose(pose)
  root.position.set(...position)
  root.rotation.copy(eulerOf(turnDeg))
  root.updateMatrixWorld(true)

  const middle = new Vector3(0, EYE[1], EYE[2])
    .sub(rig.restPlace('head'))
    .applyQuaternion(rig.turned('head'))
    .add(rig.place('head'))

  middle.y += character.raised
  root.localToWorld(middle)

  return [middle.x, middle.y, middle.z]
}

describe('eyes', () => {
  it('roll in their sockets, and nothing else that is hard goes along', () => {
    const field = skinFieldOf({ eyeLookOutLeft: 1, eyeLookInRight: 1, eyeLookUpLeft: 0.5 })
    const left = warpPoint(PUPIL, { field, isSkin: false })
    const right = warpPoint([-PUPIL[0], PUPIL[1], PUPIL[2]], { field, isSkin: false })
    const teeth: Vec3 = [0.02, 1.497, 0.12]

    expect(left[0]).toBeGreaterThan(PUPIL[0] + 0.006)
    expect(left[1]).toBeGreaterThan(PUPIL[1] + 0.002)
    expect(right[0]).toBeGreaterThan(-PUPIL[0] + 0.006)
    expect(warpPoint(teeth, { field, isSkin: false })).toEqual(teeth)
  })

  it('stay on the camera from any side in front, while the head breathes and sways', () => {
    for (const azimuth of [-90, -50, -15, 0, 30, 70, 90]) {
      for (const at of range(0, 1.01, 0.1)) {
        expect(missOf(sceneAt(azimuth), at), `camera at ${String(azimuth)}`).toBeLessThan(2.5)
      }
    }
  })

  it('do not twist the neck for something behind', () => {
    const scene = sceneAt(180)
    const moment = clipMoment(0.5, 5)
    const [object] = scene.objects

    if (!object?.body) {
      throw new Error('No person')
    }

    const look = lookPlace(scene, { object, moment })
    const { pose } = livingBody({ object, body: object.body, moment, look })

    expect(look).toEqual(shotCameraAt(scene, moment).position)
    expect(isLookBehind(scene, { object, moment })).toBe(true)
    expect(isLookBehind(sceneAt(60), { object, moment })).toBe(false)
    expect(Math.abs(pose.turns.head?.[1] ?? 0)).toBeLessThan(5)
  })

  it('follow an object, and let go when it is deleted', () => {
    const scene = sceneAt(0, 'box-1')
    const [person] = scene.objects
    const moment = clipMoment(0, 5)

    expect(person && lookPlace(scene, { object: person, moment })?.[0]).toBeCloseTo(-1.6)

    const alone = { ...scene, objects: scene.objects.slice(0, 1) }

    expect(person && lookPlace(alone, { object: person, moment })).toBeNull()
  })

  it('keep the look in a single shot', () => {
    const [still] = toStill(sceneAt(50), 0.5).objects

    expect(still?.body?.lookAt).toBeUndefined()
    expect(still?.body?.poseKeys[0]?.pose.turns.head?.[1]).toBeGreaterThan(8)
    expect(still?.body?.faceKeys[0]?.weights.eyeLookOutLeft).toBeGreaterThan(0.1)
  })

  it('meet the eyes of somebody who jumps, and theirs meet back', () => {
    const scene = facingScene()
    const [watcher, jumper] = scene.objects

    if (!watcher || !jumper) {
      throw new Error('Two people are needed')
    }

    for (const frame of range(0, 48)) {
      const moment = clipMoment(frame / 119, 5)

      for (const [person, other] of [
        [watcher, jumper],
        [jumper, watcher],
      ] as const) {
        const target = drawnEyes(scene, other, moment)
        const look = lookPlace(scene, { object: person, moment }) ?? [0, 0, 0]

        expect(lengthVec(subVec(look, target)), `frame ${String(frame)}`).toBeLessThan(0.02)
      }
    }
  })
})
