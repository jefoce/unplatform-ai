import { isEmpty } from 'lodash-es'

import { missingModelIdsOf, type ToolErrorBody } from '@/core/tools/tool-types'

import type { ToolModelDownload } from './use-tool-model-download'

/**
 * Opens the shared pack dialog when the error names a missing model.
 * Returns true when the dialog was opened.
 */
export function openMissingModels(
  download: ToolModelDownload,
  error: string | ToolErrorBody | null | undefined,
): boolean {
  const missingIds = missingModelIdsOf(error)

  if (isEmpty(missingIds)) {
    return false
  }

  download.openFor(missingIds)

  return true
}
