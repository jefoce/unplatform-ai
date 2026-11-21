import { IMAGE_REFERENCE_MAX } from '@/core/constants'
import { DEFAULT_IMAGE_PRESET_ID, findImagePreset, IMAGE_PRESETS } from '@/core/presets/image'
import type { ImagePreset } from '@/core/presets/image/types'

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
 * A mask is an input reference, so the model must accept references.
 */
export function isImageMaskCapable(preset: ImagePreset): boolean {
  return imageReferenceMax(preset) > 0 && preset.params.includes('input_references')
}

const MASK_GENERATE_UNAVAILABLE_REASON =
  'No ComfyUI model accepts masks. Add UPAI Mask to a workflow.'

/**
 * Null when the preset accepts masks for a generation, otherwise the reason.
 */
export function imageMaskGenerateReason(preset: ImagePreset): string | null {
  if ((preset.maskMax ?? 0) > 0) {
    return null
  }

  return MASK_GENERATE_UNAVAILABLE_REASON
}

/**
 * Extra mask refs sit next to the primary image inside the same cap.
 */
export function imageMaskRefMax(preset: ImagePreset): number {
  if (!isImageMaskCapable(preset)) {
    return 0
  }

  return Math.max(0, imageReferenceMax(preset) - 1)
}
