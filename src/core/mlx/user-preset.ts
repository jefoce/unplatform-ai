import { isNil } from 'lodash-es'
import { z } from 'zod'

import { LOCAL_LORAS_MAX, LocalLoraSchema } from '../schemas/local-run'
import type { MlxModelKind } from './mlx-layouts'
import { modelPresetOf, pixelLimitOf } from './model-options'
import { MlxRunSettingsSchema, settingsIssue } from './run-settings'

export const MLX_NAME_MAX = 40
export const MLX_PRESETS_MAX = 20
export const MLX_RESOLUTIONS_MAX = 20
const MLX_SIDE_MIN = 256

export const MLX_SIDE_MAX = 8192

/** The first pass of the video pipeline runs at half size, so its sides need twice the step. */
const SIDE_STEPS = { image: 32, video: 64, audio: 1 } satisfies Record<MlxModelKind, number>

export const MlxNameSchema = z.string().trim().min(1).max(MLX_NAME_MAX)

const SideSchema = z.number().int().min(MLX_SIDE_MIN).max(MLX_SIDE_MAX)

/** A resolution the user added to a model. */
export const MlxSizeSchema = z.object({ width: SideSchema, height: SideSchema })

export type MlxSize = z.infer<typeof MlxSizeSchema>

/** Settings a user saved for one model. Null keeps what the model itself says. */
export const MlxUserPresetSchema = MlxRunSettingsSchema.extend({
  id: z.string().regex(/^[a-z0-9]{1,12}$/),
  name: MlxNameSchema,

  /** Label from the model's resolution menu. */
  resolution: z.string().max(40).nullable().default(null),
  loras: z.array(LocalLoraSchema).max(LOCAL_LORAS_MAX).default([]),
})

export type MlxUserPreset = z.infer<typeof MlxUserPresetSchema>

export function sideStepOf(kind: MlxModelKind): number {
  return SIDE_STEPS[kind]
}

/** Nearest side the model accepts. */
function snapSide(value: number, kind: MlxModelKind): number {
  const step = sideStepOf(kind)

  return Math.round(value / step) * step
}

export function snapSize(size: MlxSize, kind: MlxModelKind): MlxSize {
  return { width: snapSide(size.width, kind), height: snapSide(size.height, kind) }
}

export function sizeLabelOf(size: MlxSize): string {
  return `${size.width}×${size.height}`
}

/** Why this model cannot use the preset, or null when it can. */
export function userPresetIssue(preset: MlxUserPreset, base: string): string | null {
  const model = modelPresetOf(base)

  if (isNil(model)) {
    return 'Choose first how to run this model'
  }

  return settingsIssue(preset, model)
}

/** Why this model cannot draw the size, or null when it can. */
export function sizeIssue(size: MlxSize, base: string): string | null {
  const model = modelPresetOf(base)

  if (isNil(model)) {
    return 'Choose first how to run this model'
  }

  const { width, height } = size
  const step = sideStepOf(model.kind)

  if (!MlxSizeSchema.safeParse(size).success) {
    return `Each side must be ${MLX_SIDE_MIN} to ${MLX_SIDE_MAX} pixels`
  }

  if (width % step !== 0 || height % step !== 0) {
    return `Width and height must be multiples of ${step}`
  }

  const limit = pixelLimitOf(model)

  if (width * height > limit) {
    return `This model makes at most ${megapixelText(limit)} megapixels`
  }

  return null
}

export function megapixelText(pixels: number): string {
  return (pixels / 1_000_000).toFixed(1)
}
