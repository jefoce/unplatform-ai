import { isNil, isPlainObject, isUndefined, round, sortBy } from 'lodash-es'
import { z } from 'zod'

import { SCENE_OUTPUTS } from './clip'
import { type SceneDocument, SceneDocumentSchema } from './scene-document'

/**
 * Raise this when the same scene starts to look different, for example with a new
 * face. Old renders then stay as they are and a new render gets its own hash.
 */
export const SCENE_LOOK_VERSION = 13

/**
 * Up to this look, a render made with the Pose tab open showed the selected person without
 * their own movement and gaze. Nothing in the file tells whether that happened.
 */
const LAST_UNSURE_LOOK = 12

/** Whether anyone in a scene moves or looks around by themselves, so that it could be missing. */
function hasLivingPeople(scene: SceneDocument): boolean {
  const isClip = scene.format.mode === 'clip'

  return scene.objects.some(({ body, isHidden }) => {
    return !isNil(body) && isHidden !== true && (isClip || !isNil(body.lookAt))
  })
}

/** The oldest look whose files surely show this scene. Older ones have to be made again. */
export function oldestSureLook(scene: SceneDocument): number {
  if (hasLivingPeople(scene)) {
    return LAST_UNSURE_LOOK + 1
  }

  return 1
}

const ClipShotSchema = z.object({ kind: z.literal('clip') })

/** One picture. `at` is the moment of the scene, 0 to 1. */
const StillShotSchema = z.object({ kind: z.literal('still'), at: z.number().min(0).max(1) })

const SceneShotSchema = z.discriminatedUnion('kind', [ClipShotSchema, StillShotSchema])

export type SceneShot = z.infer<typeof SceneShotSchema>

/** Everything needed to make the same file again. */
export const SceneSettingsSchema = z.object({
  look: z.number().int().min(1),
  document: SceneDocumentSchema,
  output: z.enum(SCENE_OUTPUTS),
  shot: SceneShotSchema,
})

export type SceneSettings = z.infer<typeof SceneSettingsSchema>

/** SHA-256 of the settings, in hex. */
export const SceneHashSchema = z.string().regex(/^[0-9a-f]{64}$/)

/**
 * Where a rendered file came from. Generations copy it, so the exact 3D reference
 * can be found or made again after its scene was changed or deleted.
 */
export const SceneRefSchema = z.object({
  sceneId: z.uuid(),
  hash: SceneHashSchema,

  /** Left out of lists, which are polled. Always present on disk. */
  settings: SceneSettingsSchema.optional(),
})

export type SceneRef = z.infer<typeof SceneRefSchema>

const DECIMALS = 5

function stable(value: unknown): unknown {
  if (typeof value === 'number') {
    // Adding 0 turns -0 into 0. Both draw the same picture.
    return round(value, DECIMALS) + 0
  }

  if (Array.isArray(value)) {
    return value.map(stable)
  }

  if (!isPlainObject(value)) {
    return value
  }

  const entries = Object.entries(value as object).filter(([, entry]) => {
    return !isUndefined(entry)
  })

  return Object.fromEntries(
    sortBy(entries, ([key]) => {
      return key
    }).map(([key, entry]) => {
      return [key, stable(entry)]
    }),
  )
}

/** The same text for the same picture, whatever the key order or rounding noise. */
export function canonicalText(value: unknown): string {
  return JSON.stringify(stable(value))
}

/** What decides the picture. A new name for an object does not, so it is no reason to render again. */
export function pictureText(settings: SceneSettings): string {
  const scene = settings.document

  const objects = scene.objects.map((object) => {
    return { ...object, name: undefined }
  })

  return canonicalText({ ...settings, document: { ...scene, objects } })
}

/** Where the playhead belongs to show a shot. A clip starts at its beginning. */
export function shotMoment(shot: SceneShot): number {
  if (shot.kind === 'still') {
    return shot.at
  }

  return 0
}

interface DrawnFile {
  sceneHash?: string
  scene?: SceneRef
}

/** Whether a file was drawn with the settings of this hash. */
export function isDrawnWith(file: DrawnFile, hash: string): boolean {
  return (file.sceneHash ?? file.scene?.hash) === hash
}
