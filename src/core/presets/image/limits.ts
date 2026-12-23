import { IMAGE_COUNT_MAX } from '../../constants'
import type { ImagePreset } from './types'

/**
 * Largest image count a run can request for the preset.
 */
export function imageCountMax(_preset: ImagePreset): number {
  return IMAGE_COUNT_MAX
}
