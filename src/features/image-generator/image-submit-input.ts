import { isNil } from 'lodash-es'

import type { ImageSubmitBody } from '@/core/api/image'
import { MASK_COMPOSITE_FEATHER_PX } from '@/core/constants'
import type { MaskDoc } from '@/core/mask/areas'
import type { MaskRegion } from '@/core/mask/regions'
import { maskTransportFor } from '@/core/mask/transport'
import { findImagePreset } from '@/core/presets/image'
import type { ImagePreset } from '@/core/presets/image/types'
import type { ImageGenerationInput, ImageMaskMode } from '@/core/schemas/image-record'

import { maskRefIdsOf } from './mask-doc'
import { isImageMaskCapable } from './preset'

interface MaskInputState extends ImageGenerationInput {
  maskDoc?: MaskDoc | null
}

interface MaskModeParams {
  state: MaskInputState
  preset: ImagePreset
}

function maskRegionsOf(doc: MaskDoc | null): MaskRegion[] {
  if (isNil(doc)) {
    return []
  }

  const regions: MaskRegion[] = []

  for (const area of doc.areas) {
    if (isNil(area.maskFile)) {
      continue
    }

    const refIds: string[] = []

    if (!isNil(area.refId)) {
      refIds.push(area.refId)
    }

    regions.push({
      index: regions.length + 1,
      maskId: area.maskFile,
      refIds,
    })
  }

  return regions
}

function maskModeOf(params: MaskModeParams): ImageMaskMode | null {
  const { state, preset } = params
  const masks = state.masks ?? []

  if (isNil(state.maskPrimaryImageId) || masks.length === 0) {
    return null
  }

  const stored = maskRegionsOf(state.maskDoc ?? null)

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
export function imageInputFromState(state: MaskInputState): ImageSubmitBody {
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
    body.maskRefIds = maskRefIdsOf(state.maskDoc ?? null)
    body.masks = [...(state.masks ?? [])]
    body.maskSourceRecordId = state.maskSourceRecordId ?? undefined

    body.maskMode = maskModeOf({ state, preset }) ?? undefined
  }

  return body
}
