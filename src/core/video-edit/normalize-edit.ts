import { clamp, isNil } from 'lodash-es'

import type { UploadsById } from '../api/uploads'
import { minDuration } from '../presets'
import type { VideoPreset } from '../presets/video/types'
import type { GenerationInput } from '../schemas/generation-record'
import { trimReferences } from '../trim-references'
import { presetForTab } from './edit-preset'

export interface NormalizeForPresetParams {
  input: GenerationInput
  preset: VideoPreset
  uploads?: UploadsById
}

export interface NormalizedInput {
  input: GenerationInput
  notes: string[]
}

/**
 * Fits an edit draft. The clip decides the length and the shape, so only the size, the
 * images and the seed can clash with the model.
 */
export function normalizeEdit(params: NormalizeForPresetParams): NormalizedInput {
  const { input, preset, uploads = {} } = params
  const { edit } = preset

  if (isNil(edit)) {
    return { input: { ...input, presetId: preset.id }, notes: [] }
  }

  const { references, notes } = trimReferences({
    ids: input.references,
    preset: presetForTab(preset, 'edit'),
    uploads,
  })

  let resolution = preset.defaultResolution

  if (edit.hasResolution && preset.resolutions.includes(input.resolution)) {
    resolution = input.resolution
  }

  const seed = edit.hasSeed ? input.seed : null

  return {
    input: {
      ...input,
      presetId: preset.id,
      resolution,
      references,
      seed,
      aspectRatio: 'auto',
      audio: preset.audio.default,
      quality: preset.defaultQuality,
      duration: clamp(input.duration, minDuration(preset), preset.duration.max),
    },
    notes,
  }
}
