import { isNil } from 'lodash-es'

import { type CameraKey, MAX_CAMERA_KEYS } from './camera-keys'
import type { CameraFraming } from './camera-moves'
import { keyAt, retimeKey, withKey, withoutKey } from './key-track'
import { clipMoment } from './object-motion'
import { followOffset, type SceneDocument } from './scene-document'
import { frozenFraming } from './shot-camera'
import { subVec } from './vector'

/** Keys of the camera lane. A camera without keys counts as one key at the start. */
export function cameraTrack(scene: SceneDocument): readonly CameraKey[] {
  return scene.cameraKeys ?? [{ at: 0, framing: scene.framing }]
}

/** One key left means a camera that stands still again. */
function withTrack(scene: SceneDocument, keys: readonly CameraKey[]): SceneDocument {
  const framing = keys[0]?.framing ?? scene.framing

  if (keys.length < 2) {
    return { ...scene, framing, cameraKeys: undefined }
  }

  if (keys.length > MAX_CAMERA_KEYS) {
    return scene
  }

  // Keys replace the ready move. The hand shake stays on top of them.
  const move = { ...scene.move, kind: 'static', amount: 0 } as const

  return { ...scene, framing, move, cameraKeys: [...keys] }
}

interface CameraPlace {
  at: number

  /** As seen in the scene, with the way of a followed object still in it. */
  framing: CameraFraming
}

function keyOf(scene: SceneDocument, place: CameraPlace): CameraKey {
  const { at, framing } = place

  return {
    at,
    framing: { ...framing, target: subVec(framing.target, followOffset(scene, at)) },
  }
}

/** Puts the camera here. With camera keys only at this moment, otherwise for the whole clip. */
export function placeCamera(scene: SceneDocument, place: CameraPlace): SceneDocument {
  const key = keyOf(scene, place)

  if (isNil(scene.cameraKeys)) {
    return { ...scene, framing: key.framing }
  }

  return withTrack(scene, withKey(scene.cameraKeys, key))
}

/** Where the camera ends. It starts where it stood until now. */
export function placeCameraEnd(scene: SceneDocument, framing: CameraFraming): SceneDocument {
  return withTrack(scene, withKey(cameraTrack(scene), keyOf(scene, { at: 1, framing })))
}

interface CameraMoment {
  at: number
  clipSeconds: number
}

/** Adds a key with the picture of this moment, or removes the one that is there. */
export function toggleCameraKey(scene: SceneDocument, moment: CameraMoment): SceneDocument {
  const { at, clipSeconds } = moment
  const keys = cameraTrack(scene)

  if (keyAt(keys, at)) {
    return withTrack(scene, withoutKey(keys, at))
  }

  // Shake is added again on top of the keys, so it must not be stored in one.
  const steady = { ...scene, move: { ...scene.move, shake: 0 } }
  const framing = frozenFraming(steady, clipMoment(at, clipSeconds))

  return withTrack(scene, withKey(keys, keyOf(scene, { at, framing })))
}

interface CameraRetime {
  from: number
  to: number
}

export function retimeCamera(scene: SceneDocument, change: CameraRetime): SceneDocument {
  if (isNil(scene.cameraKeys)) {
    return scene
  }

  return withTrack(scene, retimeKey({ keys: scene.cameraKeys, ...change }))
}

/** Back to one camera, where the path started. */
export function clearCameraKeys(scene: SceneDocument): SceneDocument {
  return withTrack(scene, cameraTrack(scene).slice(0, 1))
}
