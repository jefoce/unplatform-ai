import { z } from 'zod'

import { CameraKeysSchema, framingOfKeys, wrapDeg } from './camera-keys'
import {
  type CameraFraming,
  CameraFramingSchema,
  CameraMoveSchema,
  type Vec3,
} from './camera-moves'
import { ClipFormatSchema, type ClipTime } from './clip'
import { clipMoment, keyedTransform, transformAt } from './object-motion'
import { LIGHT_IDS, PEOPLE_LOOKS } from './scene-looks'
import { MAX_SCENE_OBJECTS, type SceneObject, SceneObjectSchema } from './scene-object'
import type { Speech } from './speech'
import { addVec, subVec } from './vector'

/** A whole scene: what stands in it and how the camera sees it. */
export const SceneDocumentSchema = z.object({
  format: ClipFormatSchema,
  framing: CameraFramingSchema,
  move: CameraMoveSchema,

  /** Camera set by hand at two or more moments. The first one equals `framing`. */
  cameraKeys: CameraKeysSchema.optional(),
  look: z.enum(PEOPLE_LOOKS).default('clay'),
  light: z.enum(LIGHT_IDS).default('day'),

  /** Object the camera travels with. */
  followId: z.string().max(80).optional(),

  /** Object the camera keeps turning to. */
  aimId: z.string().max(80).optional(),

  /** The saved clip has no sound. The lips still move. */
  isMuted: z.boolean().optional(),
  objects: z.array(SceneObjectSchema).max(MAX_SCENE_OBJECTS),
})

export type SceneDocument = z.infer<typeof SceneDocumentSchema>

/** Voices to hear in the clip: of everyone in the picture who speaks before it ends. */
export function voicesOf(scene: SceneDocument): Speech[] {
  return scene.objects.flatMap((object): Speech[] => {
    const speech = object.body?.speech

    if (!speech || object.isHidden === true || speech.start >= scene.format.seconds) {
      return []
    }

    return [speech]
  })
}

/** How far the followed object has gone since the start. */
export function followOffset(scene: SceneDocument, at: number): Vec3 {
  const followed = scene.objects.find((object) => {
    return object.id === scene.followId
  })

  if (!followed) {
    return [0, 0, 0]
  }

  const { seconds } = scene.format
  const [now, start] = [clipMoment(at, seconds), clipMoment(0, seconds)]

  return subVec(keyedTransform(followed, now).position, keyedTransform(followed, start).position)
}

/** Framing for one moment: from the camera keys, and along with the followed object. */
export function framingAt(scene: SceneDocument, at: number): CameraFraming {
  const { framing, cameraKeys } = scene
  let current = framing

  if (cameraKeys) {
    current = framingOfKeys(cameraKeys, at)
  }

  return { ...current, target: addVec(current.target, followOffset(scene, at)) }
}

interface FramingOnParams {
  framing: CameraFraming
  object: SceneObject
  time: ClipTime
}

/** A framing made for a character at the origin, moved to where this one is. */
export function framingOn(params: FramingOnParams): CameraFraming {
  const { framing, object, time } = params
  const { position, scale } = keyedTransform(object, time)
  const { turnDeg } = transformAt(object, time)
  const [x, y, z] = framing.target

  return {
    ...framing,
    distance: Math.min(50, Math.max(0.2, framing.distance * scale[1])),
    azimuthDeg: wrapDeg(framing.azimuthDeg + turnDeg[1]),
    target: [position[0] + x * scale[1], position[1] + y * scale[1], position[2] + z * scale[1]],
  }
}
