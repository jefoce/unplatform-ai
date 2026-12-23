import { isEmpty, isNil } from 'lodash-es'
import { z } from 'zod'

import type { UploadsById } from '../api/uploads'
import { MAX_IDS, SEED_MAX } from '../constants'
import { minDuration } from '../presets'
import type { VideoPreset } from '../presets/video/types'
import {
  FrameSlotsSchema,
  type GenerationInput,
  GENERATOR_TABS,
  VideoQualitySchema,
} from '../schemas/generation-record'
import { LocalRunSchema } from '../schemas/local-run'
import type { RuleResult, ValidationContext, ValidationResult } from './common'
import { missingInputText } from './references'
import { validateReferences } from './video-references'
import {
  validateAspect,
  validateFrames,
  validateLimits,
  validateModelStatus,
  validatePrompt,
} from './video-rules'

function durationSchema(preset: VideoPreset) {
  const min = minDuration(preset)
  const step = preset.duration.step

  return z
    .number()
    .int()
    .min(min, { message: `Minimum ${min}s` })
    .max(preset.duration.max)
    .refine(
      (value) => {
        return isNil(step) || (value - min) % step === 0
      },
      { message: 'Choose an allowed duration' },
    )
}

function qualitySchema(preset: VideoPreset) {
  return VideoQualitySchema.nullable()
    .default(null)
    .refine(
      (value) => {
        if (isNil(preset.qualities)) {
          return isNil(value)
        }

        return !isNil(value) && preset.qualities.includes(value)
      },
      { message: 'Choose an allowed quality' },
    )
}

function priceInputSchema(preset: VideoPreset) {
  return z.object({
    presetId: z.string(),
    tab: z.enum(GENERATOR_TABS),
    audio: z.boolean(),
    duration: durationSchema(preset),
    aspectRatio: z.string().refine(
      (value) => {
        return value === 'auto' || preset.aspectRatios.includes(value)
      },
      { message: 'Choose an allowed aspect ratio' },
    ),
    resolution: z.string().refine(
      (value) => {
        return preset.resolutions.includes(value)
      },
      { message: 'Choose an allowed resolution' },
    ),
    quality: qualitySchema(preset),
    frames: FrameSlotsSchema,
    references: z.array(z.string()).max(MAX_IDS),
  })
}

function createInputSchema(preset: VideoPreset) {
  return priceInputSchema(preset).extend({
    prompt: z.string().max(preset.promptMaxChars),
    seed: z.number().int().min(0).max(SEED_MAX).nullable(),
    local: LocalRunSchema.nullish(),
  })
}

type PriceInputSchema = ReturnType<typeof priceInputSchema>

type InputSchema = ReturnType<typeof createInputSchema>

export type PriceInput = z.infer<PriceInputSchema>

/** Schema for the price-only estimate request. Prompt and seed are ignored. */
export function buildPriceInputSchema(preset: VideoPreset): PriceInputSchema {
  return priceInputSchema(preset)
}

export function buildInputSchema(preset: VideoPreset): InputSchema {
  return createInputSchema(preset)
}

const DEFAULT_CONTEXT: ValidationContext = { modelStatus: 'unverified', modelReason: null }

interface ValidateInputParams {
  input: GenerationInput
  uploads: UploadsById
  preset: VideoPreset
  ctx?: ValidationContext
}

interface VideoValidationReasons {
  provider: string | null
  reference: string | null
  settings: string | null
  prompt: string | null
  frames: string | null
  references: string | null
  mentions: string | null
  limit: string | null
}

export interface VideoInputDetails {
  validation: ValidationResult
  reasons: VideoValidationReasons
}

function emptyReasons(): VideoValidationReasons {
  return {
    provider: null,
    reference: null,
    settings: null,
    prompt: null,
    frames: null,
    references: null,
    mentions: null,
    limit: null,
  }
}

interface SchemaIssue {
  path: readonly PropertyKey[]
  message: string
}

function schemaErrors(issues: readonly SchemaIssue[], reasons: VideoValidationReasons): string[] {
  return issues.map((issue) => {
    const field = issue.path.join('.')
    const label = field === '' ? 'input' : field
    const text = `${label}: ${issue.message}`
    const key = issue.path[0]

    if (key === 'prompt' && isNil(reasons.prompt)) {
      reasons.prompt = text
    } else if (key === 'frames' && isNil(reasons.frames)) {
      reasons.frames = text
    } else if (key === 'references' && isNil(reasons.references)) {
      reasons.references = text
    } else if (isNil(reasons.settings)) {
      reasons.settings = text
    }

    return text
  })
}

function contextOf(ctx: ValidationContext | undefined): ValidationContext {
  if (isNil(ctx)) {
    return DEFAULT_CONTEXT
  }

  return ctx
}

function schemaFor(preset: VideoPreset, isSettingsOnly: boolean): InputSchema | PriceInputSchema {
  if (isSettingsOnly) {
    return buildPriceInputSchema(preset)
  }

  return buildInputSchema(preset)
}

function statusFor(ctx: ValidationContext, isSettingsOnly: boolean): RuleResult {
  if (isSettingsOnly) {
    return { errors: [], warnings: [] }
  }

  return validateModelStatus(ctx)
}

function firstError(result: RuleResult | null): string | null {
  if (isNil(result)) {
    return null
  }

  return result.errors[0] ?? null
}

function runValidation(params: ValidateInputParams, isSettingsOnly: boolean): VideoInputDetails {
  const { input, uploads, preset, ctx } = params
  const context = contextOf(ctx)
  const status = statusFor(context, isSettingsOnly)
  const schema = schemaFor(preset, isSettingsOnly)
  const reasons = emptyReasons()

  reasons.provider = firstError(status)
  reasons.reference = missingInputText({ input, uploads })

  const parsed = schema.safeParse(input)

  if (!parsed.success) {
    const errors = schemaErrors(parsed.error.issues, reasons)

    return {
      validation: { ok: false, errors: [...status.errors, ...errors], warnings: [] },
      reasons,
    }
  }

  const aspect = validateAspect(input, preset)
  let prompt: RuleResult | null = null

  if (!isSettingsOnly) {
    prompt = validatePrompt(input, preset)
  }

  const frames = validateFrames({ input, uploads, preset })
  const references = validateReferences({ input, uploads, preset, ctx: context })
  const limits = validateLimits({ input, uploads, preset, ctx: context })

  reasons.settings = firstError(aspect)
  reasons.prompt = firstError(prompt)
  reasons.frames = firstError(frames)
  reasons.references = firstError(references)
  reasons.mentions = references.mentions[0] ?? null
  reasons.limit = firstError(limits)

  const groups: RuleResult[] = [status, aspect]

  if (!isNil(prompt)) {
    groups.push(prompt)
  }

  groups.push(frames, references, limits)

  const errors = groups.flatMap((group) => {
    return group.errors
  })

  const warnings = groups.flatMap((group) => {
    return group.warnings
  })

  return {
    validation: { ok: isEmpty(errors), errors, warnings },
    reasons,
  }
}

export function validateInput(params: ValidateInputParams): ValidationResult {
  return runValidation(params, false).validation
}

/**
 * Full validation with the first reason of each blocking kind.
 */
export function validateInputDetails(params: ValidateInputParams): VideoInputDetails {
  return runValidation(params, false)
}

/**
 * Everything except the prompt and model status, so the price shows while the prompt is empty.
 */
export function validateSettings(params: ValidateInputParams): ValidationResult {
  return runValidation(params, true).validation
}
