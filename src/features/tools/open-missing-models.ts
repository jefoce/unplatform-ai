import { isEmpty, isNil } from 'lodash-es'

import {
  missingModelIdsOf,
  type ModelMissingBody,
  TOOL_MODEL_MISSING_ERROR,
  type ToolErrorBody,
  ToolErrorBodySchema,
} from '@/core/tools/tool-types'
import { ApiError } from '@/lib/fetcher'

import type { ToolModelDownload } from './use-tool-model-download'

/**
 * Typed model_missing body carried by an API error, or null.
 */
export function missingModelBodyOf(cause: unknown): ModelMissingBody | null {
  if (!(cause instanceof ApiError) || isNil(cause.body)) {
    return null
  }

  const parsed = ToolErrorBodySchema.safeParse(cause.body)

  if (!parsed.success || parsed.data.code !== TOOL_MODEL_MISSING_ERROR) {
    return null
  }

  return parsed.data
}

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
