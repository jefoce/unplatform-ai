import { sumBy } from 'lodash-es'
import { z } from 'zod'

import { BRAND_KEYS } from '../brands'
import type { MlxSpareBytes } from './bytes-left'
import { LORA_ROLES } from './lora-roles'
import { MLX_MODEL_KINDS, MLX_RUNTIMES, type MlxModelKind } from './mlx-layouts'
import { type MlxRunSettings, MlxRunSettingsSchema, NO_SETTINGS } from './run-settings'
import {
  MLX_PRESETS_MAX,
  MLX_RESOLUTIONS_MAX,
  MlxNameSchema,
  type MlxSize,
  MlxSizeSchema,
  type MlxUserPreset,
  MlxUserPresetSchema,
} from './user-preset'

export const MLX_ICON_KEYS = ['mlx', ...BRAND_KEYS] as const

export type MlxIconKey = (typeof MLX_ICON_KEYS)[number]

const InstalledFileSchema = z.object({
  path: z.string().min(1),
  bytes: z.number().int().min(0),
  sha256: z.string().nullable(),
})

export type InstalledFile = z.infer<typeof InstalledFileSchema>

/** Bits a full-precision model is reduced to while it loads. The files stay as they are. */
export const MLX_LOAD_BITS = [3, 4, 5, 6, 8] as const

export type MlxLoadBits = (typeof MLX_LOAD_BITS)[number]

/** Commit of a Hugging Face repo, or number of a Civitai version. */
export const LORA_REVISION = /^(?:[0-9a-f]{40}|[1-9]\d{0,9})$/

/** `base` of a model nobody told us how to run. */
export const UNKNOWN_BASE = 'unknown'

/** Present when the download is a LoRA for another model, with what it needs to work. */
const InstalledLoraSchema = z.object({
  base: z.string().min(1),

  /** LoRA scale at 100% strength. */
  scale: z.number().min(0).max(2),
  steps: z.number().int().min(1).nullable(),
  guidance: z.number().min(0).nullable(),
  scheduler: z.string().nullable(),

  /** Words the prompt needs for it to act. */
  trigger: z.string().nullable().default(null),

  /** Noise levels a speed LoRA was trained on, down to 0. Null keeps the model's own. */
  sigmas: z.array(z.number().min(0).max(1)).min(2).max(33).readonly().nullable().default(null),

  /** Set for an add-on the engine runs in its own way. Null for a plain LoRA. */
  role: z.enum(LORA_ROLES).nullable().default(null),

  /** Adds fresh noise after every step, the way its author trained it. */
  isRenoised: z.boolean().default(false),

  /** Works only while the noise level is at least this. */
  minSigma: z.number().nullable().default(null),
})

export type InstalledLora = z.infer<typeof InstalledLoraSchema>

/** `model.json` in the folder of one model. The id never changes on a rename. */
export const MlxInstalledModelSchema = z.object({
  id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,60}$/),
  repoId: z.string().min(1),
  revision: z.string().regex(LORA_REVISION),
  layoutId: z.string().min(1),
  runtime: z.enum(MLX_RUNTIMES),
  base: z.string().min(1),
  kind: z.enum(MLX_MODEL_KINDS),
  name: MlxNameSchema,
  icon: z.enum(MLX_ICON_KEYS),
  files: z.array(InstalledFileSchema).min(1),
  licenseName: z.string().nullable(),
  acceptedLicenseAt: z.string().nullable(),
  addedAt: z.string(),
  presets: z.array(MlxUserPresetSchema).max(MLX_PRESETS_MAX).default([]),
  resolutions: z.array(MlxSizeSchema).max(MLX_RESOLUTIONS_MAX).default([]),
  settings: MlxRunSettingsSchema.default(NO_SETTINGS),
  loadBits: z.literal(MLX_LOAD_BITS).nullable().default(null),
  lora: InstalledLoraSchema.nullable().default(null),

  /** The check could not prove the engine loads it. The user chose how to run it. */
  isUnverified: z.boolean().default(false),

  /** Set once every file is verified. */
  installedAt: z.string().nullable(),
})

export type MlxInstalledModel = z.infer<typeof MlxInstalledModelSchema>

export const MLX_MODEL_STATES = ['queued', 'downloading', 'paused', 'failed', 'installed'] as const

type MlxModelState = (typeof MLX_MODEL_STATES)[number]

export interface MlxModelView {
  id: string
  repoId: string
  name: string
  icon: MlxIconKey
  kind: MlxModelKind
  base: string
  presets: readonly MlxUserPreset[]
  resolutions: readonly MlxSize[]
  settings: MlxRunSettings
  loadBits: MlxLoadBits | null
  lora: InstalledLora | null

  /** Repo path of a LoRA file. Null for a model. */
  loraPath: string | null
  isUnverified: boolean
  state: MlxModelState
  bytesDone: number
  bytesTotal: number
  error: string | null
}

export const MLX_ENGINE_STATES = [
  'unsupported',
  'absent',
  'installing',
  'failed',
  'installed',
] as const

export type MlxEngineState = (typeof MLX_ENGINE_STATES)[number]

export interface MlxEngineView {
  state: MlxEngineState
  version: string
  bytesDone: number
  bytesTotal: number
  reason: string | null
}

export interface MlxStatusResponse {
  engine: MlxEngineView
  models: MlxModelView[]
  spareBytes: MlxSpareBytes

  /** Most memory one run may take: what the user chose, or all this Mac can give. */
  memoryLimitBytes: number
  memoryMaxBytes: number
}

export function mlxWeightsBytes(files: readonly InstalledFile[]): number {
  return sumBy(files, 'bytes')
}
