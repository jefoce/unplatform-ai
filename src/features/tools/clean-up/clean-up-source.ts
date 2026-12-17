import { isNil } from 'lodash-es'

import type { ToolSource } from '@/core/schemas/tool-record'

import type { MaskEditorTarget } from '../mask/use-mask-target'

/**
 * Record source a clean up run reads, or null for an unsaved upload.
 */
export function cleanUpSourceOf(target: MaskEditorTarget): ToolSource | null {
  if (isNil(target.recordId)) {
    return null
  }

  return {
    recordKind: 'image',
    recordId: target.recordId,
    outputId: target.versionId ?? undefined,
  }
}
