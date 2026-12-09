import { isNil } from 'lodash-es'

import { presetIdFor } from '../presets/custom'
import type { ToolAvailabilityEntry } from './tool-types'

/**
 * Custom preset id behind a tool engine.
 * Returns null for a builtin engine.
 */
export function toolPresetIdOf(entry: ToolAvailabilityEntry): string | null {
  if (entry.engine !== 'custom' || isNil(entry.endpointId)) {
    return null
  }

  return presetIdFor(entry.endpointId, entry.modelId)
}
