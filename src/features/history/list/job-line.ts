import { MLX_ENDPOINT_ID } from '@/core/endpoints'
import { endpointIdFromPresetId } from '@/core/presets/custom'

import type { JobCategory, JobLine } from './job-types'

/** Images and videos of this Mac wait in one line, because the engine runs one at a time. */
export function jobLineOf(presetId: string, category: JobCategory): JobLine {
  if (endpointIdFromPresetId(presetId) === MLX_ENDPOINT_ID) {
    return 'mlx'
  }

  return category
}
