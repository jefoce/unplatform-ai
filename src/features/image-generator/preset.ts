import { isNil } from 'lodash-es'

import { IMAGE_REFERENCE_MAX } from '@/core/constants'
import {
  canTakeAreaRefs,
  canTakeMask,
  maskImageCount,
  maskTransportForPreset,
} from '@/core/mask/images'
import { DEFAULT_IMAGE_PRESET_ID, findImagePreset, IMAGE_PRESETS } from '@/core/presets/image'
import type { ImagePreset } from '@/core/presets/image/types'
import {
  isMaskPresetAvailable,
  useMaskAvailabilityStore,
} from '@/features/shared/mask-availability'
import type { MaskModelSwitch } from '@/features/shared/mask-editor-request'
import { referenceLimitText } from '@/features/shared/reference-text'

/**
 * Preset for a stored id, falling back to the default for display only.
 */
export function currentImagePreset(id: string): ImagePreset {
  return findImagePreset(id) ?? findImagePreset(DEFAULT_IMAGE_PRESET_ID) ?? IMAGE_PRESETS[0]
}

/**
 * Native reference cap shared with the submit schema.
 */
export function imageReferenceMax(preset: ImagePreset): number {
  return Math.min(preset.referenceMax, IMAGE_REFERENCE_MAX)
}

/**
 * The default model a mask flow switches to, the first available one.
 */
export function defaultMaskPreset(): ImagePreset | null {
  const { isLoaded, ready } = useMaskAvailabilityStore.getState()
  const candidates = isLoaded ? ready : IMAGE_PRESETS

  const preferred = candidates.find((preset) => {
    return preset.id === DEFAULT_IMAGE_PRESET_ID
  })

  if (!isNil(preferred) && canTakeAreaRefs(preferred)) {
    return preferred
  }

  return (
    candidates.find((preset) => {
      return canTakeAreaRefs(preset)
    }) ?? null
  )
}

export const NO_MASK_MODEL_HINT = 'Enable a model that supports masks in Settings.'

/**
 * Reason when no ready model can take a mask reference.
 */
export function noMaskModelReason(preset: ImagePreset): string {
  return `${preset.title} can't use reference images for masks. ${NO_MASK_MODEL_HINT}`
}

/**
 * The banner that offers a switch when the model has no free area-ref slot.
 */
export function maskModelSwitch(preset: ImagePreset): MaskModelSwitch | null {
  if (canTakeAreaRefs(preset)) {
    return null
  }

  // A native mask needs no area reference, so it is not a dead end.
  if (maskTransportForPreset(preset, 0) !== 'guide') {
    return null
  }

  const target = defaultMaskPreset()

  if (isNil(target) || target.id === preset.id) {
    return null
  }

  return {
    reason: `${preset.title} can't use reference images for masks.`,
    label: `Switch to ${target.title}`,
  }
}

/**
 * Model an editor opened for a record uses, in order of preference:
 * the record model when its transport is native, the record or bar model with
 * free area refs, then the default mask model.
 */
function canEditMask(preset: ImagePreset): boolean {
  if (maskTransportForPreset(preset, 0) !== 'guide') {
    return true
  }

  return canTakeAreaRefs(preset)
}

/**
 * Model an editor opened for a record uses: record, bar, then default.
 * Null when no ready model can edit a mask.
 */
export function maskPresetForRecord(
  recordPresetId: string | undefined,
  barPresetId: string,
): ImagePreset | null {
  let record: ImagePreset | null = null

  if (!isNil(recordPresetId)) {
    record = findImagePreset(recordPresetId)
  }

  if (!isNil(record) && canEditMask(record) && isMaskPresetAvailable(record.id)) {
    return record
  }

  const bar = findImagePreset(barPresetId)

  if (!isNil(bar) && canEditMask(bar) && isMaskPresetAvailable(bar.id)) {
    return bar
  }

  return defaultMaskPreset()
}

interface ImageCountBlockParams {
  preset: ImagePreset
  refCount: number
  areaCount: number
}

/**
 * Blocks when the model takes fewer images than the mask transport needs.
 * The source and the guide image are never dropped, and no partial ref list is sent.
 */
export function imageCountBlockReason(params: ImageCountBlockParams): string | null {
  const { preset, refCount, areaCount } = params

  if (!canTakeMask(preset)) {
    return maskModelSwitch(preset)?.reason ?? noMaskModelReason(preset)
  }

  const limit = imageReferenceMax(preset)

  const { isAllowed } = maskImageCount({
    transport: maskTransportForPreset(preset, areaCount),
    refCount,
    referenceMax: limit,
  })

  if (isAllowed) {
    return null
  }

  return `${referenceLimitText(limit)} Remove a reference or an area.`
}

export const GUIDE_MASK_WARNING =
  'This model has no mask support. The app guides it with a marked copy of the image and pastes the result back into your areas.'

const UNION_MASK_WARNING = 'This model takes one mask. Your areas are merged into one.'

/**
 * Why the MASK card warns, from the transport and the number of areas.
 */
export function maskCardWarning(preset: ImagePreset, areaCount: number): string | null {
  if (!canTakeMask(preset)) {
    return maskModelSwitch(preset)?.reason ?? noMaskModelReason(preset)
  }

  const transport = maskTransportForPreset(preset, areaCount)

  if (transport === 'guide') {
    return GUIDE_MASK_WARNING
  }

  if (transport === 'native-union' && areaCount > (preset.maskMax ?? 0)) {
    return UNION_MASK_WARNING
  }

  return null
}
