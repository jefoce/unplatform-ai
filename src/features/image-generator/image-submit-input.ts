import { isNil } from 'lodash-es'

import type { ImageSubmitBody } from '@/core/api/image'
import { MASK_COMPOSITE_FEATHER_PX } from '@/core/constants'
import type { MaskDoc } from '@/core/mask/areas'
import { maskTransportForPreset } from '@/core/mask/images'
import { findImagePreset } from '@/core/presets/image'
import type { ImagePreset } from '@/core/presets/image/types'
import type { ImageGenerationInput, ImageMaskMode } from '@/core/schemas/image-record'

import { hasMaskDraft, maskRefIdsOf, maskRegionsOf } from './mask-doc'

interface MaskSourceUpload {
  sourceRecordId?: string
}

interface MaskInputState extends ImageGenerationInput {
  maskDoc?: MaskDoc | null
  uploadsById?: Record<string, MaskSourceUpload>
}

interface MaskModeParams {
  state: MaskInputState
  preset: ImagePreset
}

function maskModeOf(params: MaskModeParams): ImageMaskMode | null {
  const { state, preset } = params
  const masks = state.masks ?? []

  if (isNil(state.maskPrimaryImageId) || masks.length === 0) {
    return null
  }

  const stored = maskRegionsOf(state.maskDoc ?? null)

  return {
    transport: maskTransportForPreset(preset, stored.length),
    feather: MASK_COMPOSITE_FEATHER_PX,
    regions: stored,
  }
}

/**
 * Record a mask edit attaches to. The stored field wins, then the primary
 * upload's origin, so a picked upload still edits the record it came from.
 */
function maskSourceRecordIdOf(state: MaskInputState): string | undefined {
  if (!isNil(state.maskSourceRecordId)) {
    return state.maskSourceRecordId
  }

  if (isNil(state.maskPrimaryImageId)) {
    return undefined
  }

  return state.uploadsById?.[state.maskPrimaryImageId]?.sourceRecordId
}

/**
 * Picks only the input fields, never the store's uploads or action functions.
 */
export function imageInputFromState(state: MaskInputState): ImageSubmitBody {
  const preset = findImagePreset(state.presetId)
  const hasMask = hasMaskDraft(state)

  const body: ImageSubmitBody = {
    presetId: state.presetId,
    prompt: state.prompt,
    count: state.count,
    aspectRatio: state.aspectRatio,
    resolution: state.resolution,
    quality: state.quality,
    background: state.background,
    complexity: state.complexity ?? null,
    references: [...state.references],
    seed: state.seed,
  }

  if (hasMask) {
    body.maskPrimaryImageId = state.maskPrimaryImageId ?? null
    body.maskRefIds = maskRefIdsOf(state.maskDoc ?? null)
    body.masks = [...(state.masks ?? [])]
    body.maskSourceRecordId = maskSourceRecordIdOf(state)
    body.maskDoc = state.maskDoc ?? undefined

    if (!isNil(preset)) {
      body.maskMode = maskModeOf({ state, preset }) ?? undefined
    }
  }

  return body
}
