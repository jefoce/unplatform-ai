import { isNil } from 'lodash-es'

import { IMAGE_REFERENCE_MAX } from '../constants'
import type { PricingInfo } from '../pricing/types'
import type { GenerationInput } from '../schemas/generation-record'
import type { ImageGenerationInput } from '../schemas/image-record'
import { findImagePreset } from './image'
import type { ImagePreset } from './image/types'
import { resolveReuseModel, type ReuseImageResult, type ReuseVideoResult } from './model-successors'
import type { ReuseImageOptions } from './reuse-price'

export interface ReuseVideoInputResult {
  result: ReuseVideoResult
  input: GenerationInput
}

export interface ReuseImageInputResult {
  result: ReuseImageResult
  input: ImageGenerationInput
}

function isImageInput(
  input: GenerationInput | ImageGenerationInput,
): input is ImageGenerationInput {
  return 'count' in input
}

interface ImageExtraParams {
  preset: ImagePreset | null
  references: readonly string[]
}

interface ImageExtra {
  references: string[]
  notes: string[]
}

function imageExtra(params: ImageExtraParams): ImageExtra {
  const { preset, references } = params
  const notes: string[] = []

  if (isNil(preset)) {
    return { references: [...references], notes }
  }

  const cap = Math.min(preset.referenceMax, IMAGE_REFERENCE_MAX)
  let nextReferences = [...references]

  if (nextReferences.length > cap) {
    const removed = nextReferences.length - cap
    const suffix = removed === 1 ? '' : 's'

    nextReferences = nextReferences.slice(0, cap)
    notes.push(`Removed ${removed} image reference${suffix}`)
  }

  return { references: nextReferences, notes }
}

interface ResolveImageReuseParams {
  modelId: string
  options: ReuseImageOptions
  pricing?: PricingInfo | null
}

/**
 * Resolves a deprecated image id and maps its options onto the target preset.
 */
export function resolveImageReuse(params: ResolveImageReuseParams): ReuseImageResult {
  const { modelId, options, pricing } = params

  return resolveReuseModel({ kind: 'image', modelId, options, pricing })
}

/**
 * Resolves the model a reuse should load and maps its options back onto the input.
 */
export function reuseInputFor(
  input: GenerationInput,
  pricing?: PricingInfo | null,
): ReuseVideoInputResult

export function reuseInputFor(
  input: ImageGenerationInput,
  pricing?: PricingInfo | null,
): ReuseImageInputResult

export function reuseInputFor(
  input: GenerationInput | ImageGenerationInput,
  pricing?: PricingInfo | null,
): ReuseVideoInputResult | ReuseImageInputResult {
  if (isImageInput(input)) {
    const result = resolveImageReuse({
      modelId: input.presetId,
      pricing,
      options: {
        aspectRatio: input.aspectRatio,
        resolution: input.resolution,
        quality: input.quality,
        background: input.background,
        complexity: input.complexity ?? null,
      },
    })

    const extra = imageExtra({
      preset: findImagePreset(result.presetId),
      references: input.references,
    })

    const changes = [...result.changes, ...extra.notes]

    return {
      result: { ...result, changes },
      input: {
        ...input,
        presetId: result.presetId,
        aspectRatio: result.options.aspectRatio,
        resolution: result.options.resolution,
        quality: result.options.quality,
        background: result.options.background,
        complexity: result.options.complexity,
        references: extra.references,
      },
    }
  }

  const result = resolveReuseModel({
    kind: 'video',
    modelId: input.presetId,
    pricing,
    options: {
      aspectRatio: input.aspectRatio,
      resolution: input.resolution,
      duration: input.duration,
      audio: input.audio,
    },
  })

  return {
    result,
    input: {
      ...input,
      presetId: result.presetId,
      aspectRatio: result.options.aspectRatio,
      resolution: result.options.resolution,
      duration: result.options.duration,
      audio: result.options.audio,
    },
  }
}
