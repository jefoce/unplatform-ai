import { z } from 'zod'

import { MLX_ICON_KEYS } from '../mlx/installed-model'
import { MLX_PRESETS_MAX, MlxNameSchema, MlxUserPresetSchema } from '../mlx/user-preset'

export const MlxCheckBodySchema = z.object({ link: z.string().trim().min(1).max(400) })

export const MlxAddBodySchema = z.object({
  link: z.string().trim().min(1).max(400),

  /** Commit the window showed, so the user gets exactly what was checked. */
  revision: z.string().regex(/^[0-9a-f]{40}$/),
  name: MlxNameSchema,
  icon: z.enum(MLX_ICON_KEYS),
  hasAcceptedLicense: z.boolean(),
})

export type MlxAddBody = z.infer<typeof MlxAddBodySchema>

export const MlxEditBodySchema = z.object({ name: MlxNameSchema, icon: z.enum(MLX_ICON_KEYS) })

export type MlxEditBody = z.infer<typeof MlxEditBodySchema>

/** The whole list of one model. Saving, changing and deleting a preset all replace it. */
export const MlxPresetsBodySchema = z.object({
  presets: z.array(MlxUserPresetSchema).max(MLX_PRESETS_MAX),
})

export type MlxPresetsBody = z.infer<typeof MlxPresetsBodySchema>

/** One run as the picker shows it. `model` is a model id, or one with a preset. */
export const MlxMemoryBodySchema = z.object({
  model: z.string().min(1).max(130),
  resolution: z.string().max(40),
  aspectRatio: z.string().max(40),
  seconds: z.number().min(0).max(60).nullable(),
  isAccepted: z.boolean(),
})

export type MlxMemoryBody = z.infer<typeof MlxMemoryBodySchema>
