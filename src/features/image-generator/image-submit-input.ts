import { isNil } from 'lodash-es'

import type { ImageSubmitBody } from '@/core/api/image'
import { MASK_COMPOSITE_FEATHER_PX } from '@/core/constants'
import type { MaskRegion } from '@/core/mask/regions'
import { maskTransportFor } from '@/core/mask/transport'
import { findImagePreset } from '@/core/presets/image'
import type { ImagePreset } from '@/core/presets/image/types'
import type { ImageGenerationInput, ImageMaskMode } from '@/core/schemas/image-record'

import { isImageMaskCapable } from './preset'

interface MaskInputState extends ImageGenerationInput {
  maskFiles?: string[]
}

interface MaskModeParams {
  state: MaskInputState
  preset: ImagePreset
  regions: readonly MaskRegion[]
}

function maskModeOf(params: MaskModeParams): ImageMaskMode | null {
  const { state, preset, regions } = params
  const masks = state.masks ?? []

  if (isNil(state.maskPrimaryImageId) || masks.length === 0) {
    return null
  }

  const stored = regions
    .slice(0, masks.length)
    .map((region) => {
      const maskId = (state.maskFiles ?? [])[region.index - 1]

      if (isNil(maskId)) {
        return null
      }

      return { ...region, maskId }
    })
    .filter((region): region is MaskRegion => {
      return !isNil(region)
    })

  return {
    transport: maskTransportFor({
      maskMax: preset.maskMax,
      maskPrompts: preset.maskPrompts,
      hasMasksV2Feature: preset.maskPrompts,
      apiTransport: preset.maskTransport,
      areaCount: stored.length,
    }),
    feather: MASK_COMPOSITE_FEATHER_PX,
    regions: stored,
  }
}

/**
 * Picks only the input fields, never the store's uploads or action functions.
 */
export function imageInputFromState(
  state: MaskInputState,
  regions: readonly MaskRegion[] = [],
): ImageSubmitBody {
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
    body.maskSourceRecordId = state.maskSourceRecordId ?? undefined

    body.maskMode = maskModeOf({ state, preset, regions }) ?? undefined
  }

  return body
}
