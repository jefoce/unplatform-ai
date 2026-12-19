import { IMAGE_COUNT_MAX } from '../../constants'
import type { ImagePreset } from './types'

/**
 * Largest image count a run can request for the preset.
 */
export function imageCountMax(preset: ImagePreset): number {
  return Math.min(preset.maxN, IMAGE_COUNT_MAX)
}
