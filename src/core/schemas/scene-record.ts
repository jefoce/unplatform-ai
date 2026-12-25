import { z } from 'zod'

import { SCENE_OUTPUTS, SceneClipQuerySchema } from '../scene/clip'
import { SceneDocumentSchema } from '../scene/scene-document'
import { SceneHashSchema, SceneSettingsSchema } from '../scene/scene-settings'

const MAX_RENDERS = 100

/** One file made from the scene. The file itself is a normal upload. */
const SceneRenderSchema = z.object({
  hash: SceneHashSchema,
  uploadId: z.uuid(),
  kind: z.enum(['video', 'image']),
  width: z.number(),
  height: z.number(),
  createdAt: z.string(),
})

export type SceneRender = z.infer<typeof SceneRenderSchema>

/** Query of a clip upload. The hash names the settings the frames were drawn with. */
export const SceneRenderQuerySchema = SceneClipQuerySchema.extend({ hash: SceneHashSchema })

export type SceneRenderQuery = z.infer<typeof SceneRenderQuerySchema>

/** The same for one picture. */
export const SceneStillQuerySchema = SceneRenderQuerySchema.pick({ title: true, hash: true })

export type SceneStillQuery = z.infer<typeof SceneStillQuerySchema>

/** One card in the 3D history, stored in `scenes/<uuid>.json`. Newest render first. */
export const SceneRecordSchema = z.object({
  id: z.uuid(),
  createdAt: z.string(),
  updatedAt: z.string(),
  title: z.string().trim().min(1).max(80),
  favorite: z.boolean(),
  document: SceneDocumentSchema,
  output: z.enum(SCENE_OUTPUTS),
  renders: z.array(SceneRenderSchema).max(MAX_RENDERS),
})

export type SceneRecord = z.infer<typeof SceneRecordSchema>

/** Saves a finished render. Without an id, or when its record is gone, it becomes a new card. */
export const SceneSaveSchema = z.object({
  id: z.uuid().nullable(),
  title: z.string().trim().min(1).max(80).nullable(),
  uploadId: z.uuid(),
  settings: SceneSettingsSchema,
})

export type SceneSave = z.infer<typeof SceneSaveSchema>

export const ScenePatchSchema = z.object({
  title: z.string().trim().min(1).max(80).optional(),
  favorite: z.boolean().optional(),
})

export type ScenePatch = z.infer<typeof ScenePatchSchema>
