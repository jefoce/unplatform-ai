import { livingBody, movedBy } from './body-at'
import type { BodyPose } from './body-pose'
import type { CharacterBody } from './character-body'
import { faceAt } from './face-motion'
import { type ClipMoment, clipMoment, transformAt } from './object-motion'
import type { SceneDocument } from './scene-document'
import {
  limitTransform,
  type ObjectKey,
  type ObjectTransform,
  type SceneObject,
} from './scene-object'
import type { FaceWeights } from './scene-preset'
import { frozenFraming, lookPlace } from './shot-camera'

interface FreezeParams {
  body: CharacterBody
  pose: BodyPose
  eyes: FaceWeights | undefined
  moment: ClipMoment
}

function stillBody(params: FreezeParams): CharacterBody {
  const { body, pose, moment, eyes } = params

  return {
    poseKeys: [{ at: 0, pose }],
    faceKeys: [{ at: 0, weights: faceAt(body, { ...moment, eyes }) }],
    faceLoop: 'none',
    build: body.build,
    softness: body.softness,
    isBlinking: false,
    isAlive: false,
  }
}

/** Something can fly higher for a moment than an object can be placed and saved. */
function keysAt(transform: ObjectTransform): ObjectKey[] {
  return [{ at: 0, ...limitTransform(transform) }]
}

function stillObject(params: StillParams): SceneObject {
  const { scene, object, moment } = params
  const { body } = object
  const place = transformAt(object, moment)
  const frozen: SceneObject = { ...object, keys: keysAt(place), loop: 'none' }

  if (!body) {
    return frozen
  }

  const look = lookPlace(scene, { object, moment })
  const { pose, offset, eyes } = livingBody({ object, body, moment, look })

  return {
    ...frozen,
    body: stillBody({ body, pose, moment, eyes }),
    keys: keysAt(movedBy(place, offset)),
  }
}

interface StillParams {
  scene: SceneDocument
  object: SceneObject
  moment: ClipMoment
}

/** Freezes one moment of an animated scene, so it can be edited as a single shot. */
export function toStill(scene: SceneDocument, at: number): SceneDocument {
  const moment = clipMoment(at, scene.format.seconds)

  return {
    look: scene.look,
    light: scene.light,
    format: { ...scene.format, mode: 'still' },
    framing: frozenFraming(scene, moment),
    move: { kind: 'static', amount: 0, ease: 'linear', shake: 0 },
    objects: scene.objects.map((object) => {
      return stillObject({ scene, object, moment })
    }),
  }
}
