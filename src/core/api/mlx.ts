import { z } from 'zod'

import { MLX_ICON_KEYS, MLX_LOAD_BITS } from '../mlx/installed-model'
import type { RepoFile, RepoLicense } from '../mlx/repo-facts'
import { MlxRunSettingsSchema } from '../mlx/run-settings'
import {
  MLX_PRESETS_MAX,
  MLX_RESOLUTIONS_MAX,
  MlxNameSchema,
  MlxSizeSchema,
  MlxUserPresetSchema,
} from '../mlx/user-preset'
import { LocalRunSchema } from '../schemas/local-run'

export const MlxCheckBodySchema = z.object({ link: z.string().trim().min(1).max(400) })

export const MlxAddBodySchema = z.object({
  link: z.string().trim().min(1).max(400),

  /** Commit the window showed, so the user gets exactly what was checked. */
  revision: z.string().regex(/^[0-9a-f]{40}$/),
  name: MlxNameSchema,
  icon: z.enum(MLX_ICON_KEYS),
  hasAcceptedLicense: z.boolean(),

  /** How to run a model the check could not prove. `unknown` only downloads it. */
  runAs: z.string().min(1).max(120).nullable(),
})

export type MlxAddBody = z.infer<typeof MlxAddBodySchema>

/** Only the fields that change. */
export const MlxEditBodySchema = z
  .object({
    name: MlxNameSchema,
    icon: z.enum(MLX_ICON_KEYS),
    settings: MlxRunSettingsSchema,
    resolutions: z.array(MlxSizeSchema).max(MLX_RESOLUTIONS_MAX),
    loadBits: z.literal(MLX_LOAD_BITS).nullable(),

    /** Only for a model the check could not prove. */
    base: z.string().min(1).max(120),
  })
  .partial()

export type MlxEditBody = z.infer<typeof MlxEditBodySchema>

/** The whole list of one model. Saving, changing and deleting a preset all replace it. */
export const MlxPresetsBodySchema = z.object({
  presets: z.array(MlxUserPresetSchema).max(MLX_PRESETS_MAX),
})

export type MlxPresetsBody = z.infer<typeof MlxPresetsBodySchema>

/** One run as the tab shows it. */
export const MlxMemoryBodySchema = z.object({
  model: z.string().min(1).max(130),
  resolution: z.string().max(40),
  aspectRatio: z.string().max(40),
  seconds: z.number().min(0).max(60).nullable(),
  local: LocalRunSchema.nullable(),
  isAccepted: z.boolean(),
})

export type MlxMemoryBody = z.infer<typeof MlxMemoryBodySchema>

/** LoRA files of one repo. */
export interface MlxLoraCheck {
  repoId: string
  revision: string
  license: RepoLicense
  files: readonly RepoFile[]
}

export const MlxAddLoraBodySchema = z.object({
  link: z.string().trim().min(1).max(400),
  revision: z.string().regex(/^[0-9a-f]{40}$/),
  path: z.string().min(1).max(300),
  name: MlxNameSchema,
  hasAcceptedLicense: z.boolean(),
})

export type MlxAddLoraBody = z.infer<typeof MlxAddLoraBodySchema>
