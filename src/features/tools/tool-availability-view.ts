import { isNil } from 'lodash-es'

import { type ToolAvailability, toolAvailability } from '@/core/edits/tool-availability'
import type { EditStack } from '@/core/schemas/edit-stack'

import { ALL_ENABLED_TOOLS } from './tool-menu-items'

interface ToolAvailabilityViewParams {
  stack: EditStack | null | undefined
  versionId: string | null
  isVideo: boolean
}

/**
 * Tool state for the stage, every tool enabled until the stack loads.
 */
export function toolAvailabilityOf(params: ToolAvailabilityViewParams): ToolAvailability {
  const { stack, versionId, isVideo } = params

  if (isNil(stack)) {
    return ALL_ENABLED_TOOLS
  }

  return toolAvailability({ stack, versionId, isVideo })
}
