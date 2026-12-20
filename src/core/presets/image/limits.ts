import { CUSTOM_IMAGE_COUNT_MAX, IMAGE_COUNT_MAX } from '../../constants'
import type { ImagePreset } from './types'

/**
 * Largest image count a run can request for the preset.
 */
export function imageCountMax(preset: ImagePreset): number {
  const limit = preset.family === 'custom' ? CUSTOM_IMAGE_COUNT_MAX : IMAGE_COUNT_MAX

  return Math.min(preset.maxN, limit)
}
