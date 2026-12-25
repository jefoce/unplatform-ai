import { isEmpty, isNil } from 'lodash-es'

import type { ImageSubmitBody } from '@/core/api/image'
import type { MaskDoc } from '@/core/mask/areas'
import { findImagePreset } from '@/core/presets/image'
import type {
  ImageBackground,
  ImageComplexity,
  ImagePreset,
  ImageQuality,
} from '@/core/presets/image/types'
import type { ImageGenerationInput, ImageMaskMode } from '@/core/schemas/image-record'

import { hasMaskDraft, maskModeFromDoc, maskRefIdsOf } from './mask-doc'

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

  if (isNil(state.maskPrimaryImageId) || isEmpty(masks)) {
    return null
  }

  return maskModeFromDoc({
    preset,
    doc: state.maskDoc ?? null,
    feather: state.maskMode?.feather,
  })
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

function submitQuality(state: MaskInputState): Exclude<ImageQuality, 'unknown'> | null {
  const value = state.quality

  if (value === 'unknown') {
    return null
  }

  return value
}

function submitBackground(state: MaskInputState): Exclude<ImageBackground, 'unknown'> | null {
  const value = state.background

  if (value === 'unknown') {
    return null
  }

  return value
}

function submitComplexity(state: MaskInputState): Exclude<ImageComplexity, 'unknown'> | null {
  const value = state.complexity

  if (isNil(value) || value === 'unknown') {
    return null
  }

  return value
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
    quality: submitQuality(state),
    background: submitBackground(state),
    complexity: submitComplexity(state),
    references: [...state.references],
    seed: state.seed,
  }

  if (!isNil(state.local)) {
    body.local = state.local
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
