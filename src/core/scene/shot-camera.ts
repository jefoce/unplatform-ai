import { clamp } from 'lodash-es'

import { bodyOf, lookingBody, movedBy } from './body-at'
import { onHead } from './body-places'
import { floorRaise } from './body-reach'
import { cameraAt, type CameraFraming, type CameraState, type Vec3 } from './camera-moves'
import { LOOK_AT_CAMERA } from './character-body'
import type { ClipTime } from './clip'
import type { GroundedPose } from './footing'
import { EYES_MIDDLE, isBehind } from './gaze'
import { libraryItem, MANNEQUIN_ID } from './library'
import { type ClipMoment, transformAt } from './object-motion'
import { framingAt, type SceneDocument } from './scene-document'
import type { ObjectTransform, SceneObject } from './scene-object'
import { seenFrom, turnedOut } from './shape-reach'
import { addVec, lengthVec, subVec } from './vector'

const DEG = 180 / Math.PI

/** Eye height of the mannequin. */
const EYES = 1.55

/** Height to look at: the face of a person, the middle of anything else. */
function aimHeight(object: SceneObject): number {
  if (object.itemId === MANNEQUIN_ID) {
    return EYES
  }

  const tops = (libraryItem(object.itemId)?.parts ?? []).map((part) => {
    return part.at[1] + part.size[1] / 2
  })

  return Math.max(0, ...tops) / 2
}

function aimPoint(scene: SceneDocument, time: ClipTime): Vec3 | null {
  const object = scene.objects.find((item) => {
    return item.id === scene.aimId
  })

  if (!object) {
    return null
  }

  const { position, scale } = transformAt(object, time)

  return [position[0], position[1] + aimHeight(object) * scale[1], position[2]]
}

/** The camera of the clip at one moment, with everything that moves or turns it. */
export function shotCameraAt(scene: SceneDocument, moment: ClipMoment): CameraState {
  const state = cameraAt({
    framing: framingAt(scene, moment.at),
    move: scene.move,
    progress: moment.at,
    seconds: moment.seconds,
  })

  const target = aimPoint(scene, moment)

  if (!target || lengthVec(subVec(target, state.position)) < 0.05) {
    return state
  }

  return { ...state, target }
}

/** A point inside an object, as the scene sees it. */
function placeIn(transform: ObjectTransform, point: Vec3): Vec3 {
  const { position, turnDeg, scale } = transform
  const [x, y, z] = point

  return addVec(position, turnedOut(turnDeg, [x * scale[0], y * scale[1], z * scale[2]]))
}

/** Eyes of a person, wherever the drawn body carries them. The middle of anything else. */
function eyesPlace(target: LookParams, placed: GroundedPose | null): Vec3 {
  const { object, moment } = target
  const transform = transformAt(object, moment)

  if (!placed) {
    return placeIn(transform, [0, aimHeight(object), 0])
  }

  const { pose, offset } = placed
  const [x, y, z] = onHead(pose)(EYES_MIDDLE)
  const raise = floorRaise(pose, object.body?.build) + pose.lift

  return placeIn(movedBy(transform, offset), [x, y + raise, z])
}

function lookTarget(scene: SceneDocument, object: SceneObject): SceneObject | undefined {
  return scene.objects.find((other) => {
    return other.id === object.body?.lookAt && other.id !== object.id
  })
}

/** The body of a look target, turned to what it looks at itself. */
function targetBody(scene: SceneDocument, look: LookParams): GroundedPose | null {
  const { object, moment } = look
  const { body } = object
  const isStill = scene.format.mode === 'still'

  if (!body) {
    return null
  }

  const placed = bodyOf({ object, body, moment, isStill })

  if (body.lookAt === LOOK_AT_CAMERA) {
    return lookingBody({ object, body, moment, look: shotCameraAt(scene, moment).position }, placed)
  }

  const next = lookTarget(scene, object)

  if (!next) {
    return placed
  }

  // Two people who look at each other would go on forever, so this one's target does not turn.
  const nextBody = next.body
  let nextPlaced: GroundedPose | null = null

  if (nextBody) {
    nextPlaced = bodyOf({ object: next, body: nextBody, moment, isStill })
  }

  const place = eyesPlace({ object: next, moment }, nextPlaced)

  return lookingBody({ object, body, moment, look: place }, placed)
}

/** Place in the scene a person looks at, null when they look nowhere special. */
export function lookPlace(scene: SceneDocument, look: LookParams): Vec3 | null {
  const { object, moment } = look

  if (object.body?.lookAt === LOOK_AT_CAMERA) {
    return shotCameraAt(scene, moment).position
  }

  const target = lookTarget(scene, object)

  if (!target) {
    return null
  }

  const there = { object: target, moment }

  return eyesPlace(there, targetBody(scene, there))
}

/** The person would have to turn around to see what they look at. */
export function isLookBehind(scene: SceneDocument, look: LookParams): boolean {
  const place = lookPlace(scene, look)

  if (!place) {
    return false
  }

  const { position, turnDeg } = transformAt(look.object, look.moment)

  return isBehind(seenFrom(turnDeg, subVec(place, position)))
}

interface LookParams {
  object: SceneObject
  moment: ClipMoment
}

/** The camera of one moment as a camera that stands still. */
export function frozenFraming(scene: SceneDocument, moment: ClipMoment): CameraFraming {
  const state = shotCameraAt(scene, moment)
  const offset = subVec(state.position, state.target)
  const distance = Math.max(0.001, lengthVec(offset))

  return {
    target: state.target,
    distance: clamp(distance, 0.2, 50),
    azimuthDeg: Math.atan2(offset[0], offset[2]) * DEG,
    elevationDeg: clamp(Math.asin(offset[1] / distance) * DEG, -85, 85),
    fovDeg: clamp(state.fovDeg, 5, 120),
  }
}
