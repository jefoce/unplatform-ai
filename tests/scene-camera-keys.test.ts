import { describe, expect, it } from 'vitest'

import {
  cameraTrack,
  clearCameraKeys,
  placeCamera,
  placeCameraEnd,
  retimeCamera,
  toggleCameraKey,
} from '../src/core/scene/camera-edits'
import type { CameraFraming, Vec3 } from '../src/core/scene/camera-moves'
import { CLIP_START, START_FORMAT } from '../src/core/scene/clip'
import {
  framingAt,
  framingOn,
  type SceneDocument,
  SceneDocumentSchema,
} from '../src/core/scene/scene-document'
import { originTransform, type SceneObject } from '../src/core/scene/scene-object'
import { shotCameraAt } from '../src/core/scene/shot-camera'
import { toStill } from '../src/core/scene/still-shot'

const START: CameraFraming = {
  target: [0, 1, 0],
  distance: 4,
  azimuthDeg: 170,
  elevationDeg: 0,
  fovDeg: 30,
}

const END: CameraFraming = { ...START, distance: 1, azimuthDeg: -170, fovDeg: 50 }

function walker(): SceneObject {
  return {
    id: 'a',
    itemId: 'car',
    color: 'grey',
    keys: [
      { at: 0, ...originTransform([0, 0, 0]) },
      { at: 1, ...originTransform([6, 0, 0]) },
    ],
    isSmooth: false,
    isFacingPath: true,
    loop: 'none',
  }
}

function scene(change: Partial<SceneDocument> = {}): SceneDocument {
  return {
    look: 'clay',
    light: 'day',
    format: START_FORMAT,
    framing: START,
    move: { kind: 'dolly', amount: 0.6, ease: 'in-out', shake: 0.4 },
    objects: [walker()],
    ...change,
  }
}

function moment(at: number) {
  return { at, seconds: at * 5, clipSeconds: 5 }
}

describe('camera keys', () => {
  it('goes from start to end, the short way around, and replaces the ready move', () => {
    const moved = placeCameraEnd(scene(), END)

    expect(moved.move).toMatchObject({ kind: 'static', amount: 0, shake: 0.4 })
    expect(framingAt(moved, 0)).toMatchObject({ distance: 4, azimuthDeg: 170 })
    expect(framingAt(moved, 1).distance).toBeCloseTo(1)
    expect(framingAt(moved, 1).azimuthDeg).toBeCloseTo(-170)
    expect(Math.abs(framingAt(moved, 0.5).azimuthDeg)).toBeCloseTo(180)
    expect(framingAt(moved, 0.5).distance).toBeCloseTo(2)
    expect(SceneDocumentSchema.safeParse(moved).success).toBe(true)
  })

  it('changes one key with a path and the whole clip without one', () => {
    const plain = placeCamera(scene(), { at: 0, framing: END })

    expect(plain.cameraKeys).toBeUndefined()
    expect(plain.framing.distance).toBe(1)

    const moved = placeCamera(placeCameraEnd(scene(), END), { at: 0.5, framing: START })

    expect(cameraTrack(moved)).toHaveLength(3)
    expect(framingAt(moved, 1).distance).toBeCloseTo(1)
  })

  it('keeps the first key and the framing the same, also when the first key goes', () => {
    const moved = placeCameraEnd(scene(), END)
    const late = placeCamera(moved, { at: 0, framing: { ...START, distance: 9 } })

    expect(late.framing.distance).toBe(9)

    const single = toggleCameraKey(late, { at: 0, clipSeconds: 5 })

    expect(single.cameraKeys).toBeUndefined()
    expect(single.framing.distance).toBe(1)
    expect(clearCameraKeys(late).framing.distance).toBe(9)
  })

  it('takes over the picture of a ready move when a key is added', () => {
    const steady = scene({ move: { ...scene().move, shake: 0 } })
    const before = shotCameraAt(steady, moment(1))
    const keyed = toggleCameraKey(steady, { at: 1, clipSeconds: 5 })
    const after = shotCameraAt(keyed, moment(1))

    expect(cameraTrack(keyed)).toHaveLength(2)

    for (const axis of [0, 1, 2] as const) {
      expect(after.position[axis]).toBeCloseTo(before.position[axis], 4)
    }
  })

  it('puts the camera where the user stands, also behind a followed object', () => {
    const followed = placeCameraEnd(scene({ followId: 'a' }), END)

    expect(framingAt(followed, 1).target[0]).toBeCloseTo(0)
    expect(framingAt(followed, 0).target[0]).toBeCloseTo(0)
  })

  it('moves a key in time but never past its neighbour', () => {
    const three = placeCamera(placeCameraEnd(scene(), END), { at: 0.5, framing: START })
    const moved = retimeCamera(three, { from: 0.5, to: 2 })

    expect(moved.cameraKeys?.[1]?.at).toBeLessThan(1)
    expect(moved.cameraKeys).toHaveLength(3)
  })

  it('stops at the most keys a scene can store', () => {
    let full = placeCameraEnd(scene(), END)

    for (let step = 1; step < 90; step += 1) {
      full = placeCamera(full, { at: step / 90, framing: START })
    }

    expect(cameraTrack(full)).toHaveLength(50)
    expect(SceneDocumentSchema.safeParse(full).success).toBe(true)
  })
})

describe('camera aim', () => {
  it('keeps turning to a moving object from where it stands', () => {
    const still = scene({ move: { kind: 'static', amount: 0, ease: 'linear', shake: 0 } })
    const aimed = { ...still, aimId: 'a' }
    const start = shotCameraAt(aimed, moment(0))
    const end = shotCameraAt(aimed, moment(1))

    expect(end.position).toEqual(start.position)
    expect(end.target[0]).toBeCloseTo(6)
    expect(shotCameraAt({ ...still, aimId: 'gone' }, moment(1)).target).toEqual(START.target)
  })

  it('freezes with the picture of that moment', () => {
    const aimed = scene({ aimId: 'a' })
    const target = shotCameraAt(aimed, moment(0.5)).target
    const frozen = toStill(aimed, 0.5)

    expect(frozen.framing.target).toEqual(target)
    expect(frozen.aimId).toBeUndefined()
    expect(SceneDocumentSchema.safeParse(frozen).success).toBe(true)
  })

  it('frames a person who was turned many times without breaking the limits', () => {
    const object = walker()

    object.keys = [{ at: 0, ...originTransform([0, 0, 0]), turnDeg: [0, 1100, 0] as Vec3 }]

    const framing = framingOn({ framing: START, object, time: CLIP_START })

    expect(SceneDocumentSchema.safeParse(scene({ framing })).success).toBe(true)
  })
})
