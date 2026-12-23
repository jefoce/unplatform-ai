import { isNil } from 'lodash-es'

import type { ToolSource } from '@/core/schemas/tool-record'

import type { MaskEditorTarget } from '../mask/use-mask-target'

/**
 * Record or upload source a clean up run reads, or null without one.
 */
export function cleanUpSourceOf(target: MaskEditorTarget): ToolSource | null {
  if (!isNil(target.recordId)) {
    return {
      recordKind: 'image',
      recordId: target.recordId,
      outputId: target.versionId ?? undefined,
    }
  }

  if (!isNil(target.uploadId)) {
    return { uploadId: target.uploadId }
  }

  return null
}
