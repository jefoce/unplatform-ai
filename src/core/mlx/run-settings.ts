import { isNil } from 'lodash-es'
import { z } from 'zod'

import type { MlxModelPreset } from './model-presets'

export const MLX_STEPS_MAX = 100
export const MLX_GUIDANCE_MAX = 20
export const MLX_STEP_CACHE_MAX = 0.5
const NEGATIVE_PROMPT_MAX = 1000

export const MLX_DECODERS = ['best', 'fast'] as const

export type MlxDecoder = (typeof MLX_DECODERS)[number]

/** Id of the chosen add-on per menu. Null turns one off, and a missing menu keeps its default. */
const AddOnSettingsSchema = z.object({
  references: z.string().nullable().optional(),
  'reference-speed': z.string().nullable().optional(),
  detail: z.string().nullable().optional(),
  decoder: z.string().nullable().optional(),
})

export type AddOnSettings = z.infer<typeof AddOnSettingsSchema>

/** Settings of a model, a preset or a LoRA. Null means "not set here". */
export const MlxRunSettingsSchema = z.object({
  steps: z.number().int().min(1).max(MLX_STEPS_MAX).nullable().default(null),
  guidance: z.number().min(0).max(MLX_GUIDANCE_MAX).nullable().default(null),
  negativePrompt: z.string().max(NEGATIVE_PROMPT_MAX).nullable().default(null),
  scheduler: z.string().max(40).nullable().default(null),

  /** Share of steps that reuse the step before. */
  stepCache: z.number().min(0).max(MLX_STEP_CACHE_MAX).nullable().default(null),
  decoder: z.enum(MLX_DECODERS).nullable().default(null),
  addOns: AddOnSettingsSchema.nullable().default(null),

  /** MiniMax-H3 with references: the first steps at a small size, with the motion fix. */
  isTwoSize: z.boolean().nullable().default(null),
})

export type MlxRunSettings = z.infer<typeof MlxRunSettingsSchema>

export const NO_SETTINGS: MlxRunSettings = {
  steps: null,
  guidance: null,
  negativePrompt: null,
  scheduler: null,
  stepCache: null,
  decoder: null,
  addOns: null,
  isTwoSize: null,
}

interface SettingRule {
  isSet: boolean
  isKnown: boolean
  issue: string
}

/** Why this model cannot use the settings, or null when it can. */
export function settingsIssue(settings: MlxRunSettings, model: MlxModelPreset): string | null {
  const { scheduler } = settings

  const rules: SettingRule[] = [
    {
      isSet: !isNil(settings.steps),
      isKnown: !isNil(model.steps),
      issue: 'This model has a fixed number of steps',
    },
    {
      isSet: !isNil(settings.guidance),
      isKnown: !isNil(model.guidance),
      issue: 'This model does not use guidance',
    },
    {
      isSet: !isNil(settings.negativePrompt),
      isKnown: model.hasNegativePrompt,
      issue: 'This model takes no negative prompt',
    },
    {
      isSet: !isNil(settings.stepCache),
      isKnown: model.hasStepCache,
      issue: 'This model cannot skip steps',
    },
    {
      isSet: !isNil(scheduler),
      isKnown: model.schedulers.includes(scheduler ?? ''),
      issue: 'This model does not have that scheduler',
    },
    {
      isSet: !isNil(settings.decoder),
      isKnown: model.video?.hasDecoderChoice === true,
      issue: 'This model has no decoder choice',
    },
  ]

  const broken = rules.find((rule) => {
    return rule.isSet && !rule.isKnown
  })

  return broken?.issue ?? null
}

/** For every setting, the first layer that sets it wins. */
export function mergeSettings(layers: readonly MlxRunSettings[]): MlxRunSettings {
  const merged = { ...NO_SETTINGS }

  for (const layer of layers) {
    merged.steps ??= layer.steps
    merged.guidance ??= layer.guidance
    merged.negativePrompt ??= layer.negativePrompt
    merged.scheduler ??= layer.scheduler
    merged.stepCache ??= layer.stepCache
    merged.decoder ??= layer.decoder
    merged.addOns ??= layer.addOns
    merged.isTwoSize ??= layer.isTwoSize
  }

  return merged
}
