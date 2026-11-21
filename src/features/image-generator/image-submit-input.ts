import { isNil } from 'lodash-es'

import type { ImageSubmitBody } from '@/core/api/image'
import { findImagePreset } from '@/core/presets/image'
import type { ImageGenerationInput } from '@/core/schemas/image-record'

import { isImageMaskCapable } from './preset'

/**
 * Picks only the input fields, never the store's uploads or action functions.
 */
export function imageInputFromState(state: ImageGenerationInput): ImageSubmitBody {
  const preset = findImagePreset(state.presetId)
  const hasMask = !isNil(preset) && isImageMaskCapable(preset)

  const body: ImageSubmitBody = {
    presetId: state.presetId,
    prompt: state.prompt,
    count: state.count,
    aspectRatio: state.aspectRatio,
    resolution: state.resolution,
    quality: state.quality,
    background: state.background,
    references: [...state.references],
    seed: state.seed,
  }

  if (hasMask) {
    body.maskPrimaryImageId = state.maskPrimaryImageId ?? null
    body.maskRefIds = [...(state.maskRefIds ?? [])]
    body.masks = [...(state.masks ?? [])]
  }

  return body
}
