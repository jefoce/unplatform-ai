import type { GenerationInput } from '../schemas/generation-record'
import type { ImageGenerationInput } from '../schemas/image-record'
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

/**
 * Resolves a deprecated image id and maps its options onto the target preset.
 */
export function resolveImageReuse(modelId: string, options: ReuseImageOptions): ReuseImageResult {
  return resolveReuseModel({ kind: 'image', modelId, options })
}

/**
 * Resolves the model a reuse should load and maps its options back onto the input.
 */
export function reuseInputFor(input: GenerationInput): ReuseVideoInputResult
export function reuseInputFor(input: ImageGenerationInput): ReuseImageInputResult

export function reuseInputFor(
  input: GenerationInput | ImageGenerationInput,
): ReuseVideoInputResult | ReuseImageInputResult {
  if (isImageInput(input)) {
    const result = resolveImageReuse(input.presetId, {
      aspectRatio: input.aspectRatio,
      resolution: input.resolution,
      quality: input.quality,
      background: input.background,
      complexity: input.complexity ?? null,
    })

    return {
      result,
      input: {
        ...input,
        presetId: result.presetId,
        aspectRatio: result.options.aspectRatio,
        resolution: result.options.resolution,
        quality: result.options.quality,
        background: result.options.background,
        complexity: result.options.complexity,
      },
    }
  }

  const result = resolveReuseModel({
    kind: 'video',
    modelId: input.presetId,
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
