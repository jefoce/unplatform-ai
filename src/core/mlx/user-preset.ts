import { isNil } from 'lodash-es'
import { z } from 'zod'

import type { MlxModelKind } from './mlx-layouts'
import { modelPresetOf, pixelLimitOf } from './model-options'

export const MLX_NAME_MAX = 40
export const MLX_PRESETS_MAX = 20
const MLX_SIDE_MIN = 256

export const MLX_SIDE_MAX = 8192
export const MLX_STEPS_MAX = 100
export const MLX_GUIDANCE_MAX = 20

/** The first pass of the video pipeline runs at half size, so its sides need twice the step. */
const SIDE_STEPS = { image: 32, video: 64, audio: 1 } satisfies Record<MlxModelKind, number>

export const MlxNameSchema = z.string().trim().min(1).max(MLX_NAME_MAX)

const SideSchema = z.number().int().min(MLX_SIDE_MIN).max(MLX_SIDE_MAX)

const MlxSizeSchema = z.object({ width: SideSchema, height: SideSchema })

export type MlxSize = z.infer<typeof MlxSizeSchema>

/** Settings a user saved for one model. Null keeps what the model's own preset says. */
export const MlxUserPresetSchema = z.object({
  id: z.string().regex(/^[a-z0-9]{1,12}$/),
  name: MlxNameSchema,
  size: MlxSizeSchema.nullable(),
  steps: z.number().int().min(1).max(MLX_STEPS_MAX).nullable(),
  guidance: z.number().min(0).max(MLX_GUIDANCE_MAX).nullable(),
})

export type MlxUserPreset = z.infer<typeof MlxUserPresetSchema>

export function sideStepOf(kind: MlxModelKind): number {
  return SIDE_STEPS[kind]
}

/** Nearest side the model accepts. */
export function snapSide(value: number, kind: MlxModelKind): number {
  const step = sideStepOf(kind)

  return Math.round(value / step) * step
}

/** Why this model cannot use the preset, or null when it can. */
export function userPresetIssue(preset: MlxUserPreset, base: string): string | null {
  const model = modelPresetOf(base)

  if (isNil(model)) {
    return 'The engine cannot run this model'
  }

  if (!isNil(preset.steps) && isNil(model.steps)) {
    return 'This model has a fixed number of steps'
  }

  if (!isNil(preset.guidance) && isNil(model.guidance)) {
    return 'This model does not use guidance'
  }

  if (isNil(preset.size)) {
    return null
  }

  const { width, height } = preset.size
  const step = sideStepOf(model.kind)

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
