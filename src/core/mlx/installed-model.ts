import { sumBy } from 'lodash-es'
import { z } from 'zod'

import { BRAND_KEYS } from '../brands'
import { MLX_MODEL_KINDS, MLX_RUNTIMES, type MlxModelKind } from './mlx-layouts'
import {
  MLX_PRESETS_MAX,
  MlxNameSchema,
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

/** `model.json` in the folder of one model. The id never changes on a rename. */
export const MlxInstalledModelSchema = z.object({
  id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,60}$/),
  repoId: z.string().min(1),
  revision: z.string().regex(/^[0-9a-f]{40}$/),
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
  reason: string | null
}

export interface MlxStatusResponse {
  engine: MlxEngineView
  models: MlxModelView[]

  /** Most memory one run may take on this Mac. */
  memoryLimitBytes: number
}

export function mlxWeightsBytes(files: readonly InstalledFile[]): number {
  return sumBy(files, 'bytes')
}
