import { isNil } from 'lodash-es'

import { type ToolAvailability, toolAvailability } from '@/core/edits/tool-availability'
import type { EditStack } from '@/core/schemas/edit-stack'

/**
 * Every tool enabled, used until the edit stack loads.
 */
export const ALL_ENABLED_TOOLS: ToolAvailability = {
  upscale: { enabled: true, reason: null },
  remove_background: { enabled: true, reason: null },
  clean_up: { enabled: true, reason: null },
  restore: { enabled: true, reason: null },
  blur_background: { enabled: true, reason: null },
  smooth_motion: { enabled: true, reason: null },
  mask: { enabled: true, reason: null },
}

interface ToolAvailabilityViewParams {
  stack: EditStack | null
  versionId: string | null
  isVideo: boolean
}

/**
 * Tool state for the menu version, every tool enabled until the stack loads.
 */
export function toolAvailabilityOf(params: ToolAvailabilityViewParams): ToolAvailability {
  const { stack, versionId, isVideo } = params

  if (isNil(stack)) {
    return ALL_ENABLED_TOOLS
  }

  return toolAvailability({ stack, versionId, isVideo })
}
