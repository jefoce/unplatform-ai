import { isNil } from 'lodash-es'

import { IMAGE_REFERENCE_MAX } from '@/core/constants'
import { maskImageCount } from '@/core/mask/images'
import { type MaskTransport, maskTransportFor } from '@/core/mask/transport'
import { DEFAULT_IMAGE_PRESET_ID, findImagePreset, IMAGE_PRESETS } from '@/core/presets/image'
import type { ImagePreset } from '@/core/presets/image/types'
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
 * Image slots a mask transport always reserves for the source and the guide.
 */
function maskReservedSlots(transport: MaskTransport): number {
  const reserved = transport === 'guide' ? 2 : 1

  return reserved
}

/**
 * A mask is an input reference, so the model must accept the reserved slots.
 */
export function isImageMaskCapable(preset: ImagePreset): boolean {
  if (!preset.params.includes('input_references')) {
    return false
  }

  const reserved = maskReservedSlots(maskTransportForPreset(preset, 0))

  return imageReferenceMax(preset) >= reserved
}

/**
 * The one place that reads a preset's mask fields.
 * A mask is an input reference, so a model without them stays on the guide.
 */
export function maskTransportForPreset(preset: ImagePreset, areaCount: number): MaskTransport {
  if (!preset.params.includes('input_references')) {
    return 'guide'
  }

  return maskTransportFor({
    maskMax: preset.maskMax,
    maskPrompts: preset.maskPrompts,
    apiTransport: preset.maskTransport,
    areaCount,
    hasMasksV2Feature: preset.maskPrompts,
  })
}

/**
 * Extra mask refs sit next to the primary image inside the same cap. A guide
 * image takes one more slot.
 */
export function imageMaskRefMax(preset: ImagePreset): number {
  if (!isImageMaskCapable(preset)) {
    return 0
  }

  const transport = maskTransportForPreset(preset, 0)

  const reserved = maskReservedSlots(transport)

  return Math.max(0, imageReferenceMax(preset) - reserved)
}

/**
 * The default model a mask flow switches to, the first that takes references.
 */
export function defaultMaskPreset(): ImagePreset | null {
  const preferred = currentImagePreset(DEFAULT_IMAGE_PRESET_ID)

  if (imageMaskRefMax(preferred) > 0) {
    return preferred
  }

  return (
    IMAGE_PRESETS.find((preset) => {
      return imageMaskRefMax(preset) > 0
    }) ?? null
  )
}

/**
 * The banner that offers a switch when the model has no free area-ref slot.
 */
export function maskModelSwitch(preset: ImagePreset): MaskModelSwitch | null {
  if (imageMaskRefMax(preset) > 0) {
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
 * the record model with free area refs, the bar model with free area refs,
 * then the default mask model.
 */
export function maskPresetForRecord(
  recordPresetId: string | undefined,
  barPresetId: string,
): ImagePreset {
  const record = isNil(recordPresetId) ? null : findImagePreset(recordPresetId)

  if (!isNil(record) && imageMaskRefMax(record) > 0) {
    return record
  }

  const bar = findImagePreset(barPresetId)

  if (!isNil(bar) && imageMaskRefMax(bar) > 0) {
    return bar
  }

  return defaultMaskPreset() ?? currentImagePreset(barPresetId)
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

  if (!isImageMaskCapable(preset)) {
    return maskModelSwitch(preset)?.reason ?? DISABLED_MASK_WARNING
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

export const DISABLED_MASK_WARNING = "This model can't use masks"

export const GUIDE_MASK_WARNING =
  'This model has no mask support. The app guides it with a marked copy of the image and pastes the result back into your areas.'

const UNION_MASK_WARNING = 'This model takes one mask. Your areas are merged into one.'

/**
 * Why the MASK card warns, from the transport and the number of areas.
 */
export function maskCardWarning(preset: ImagePreset, areaCount: number): string | null {
  if (!isImageMaskCapable(preset)) {
    return DISABLED_MASK_WARNING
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
