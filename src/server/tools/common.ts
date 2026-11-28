import 'server-only'

import { isNil } from 'lodash-es'

import { isRecordSource, type ToolRecord } from '@/core/schemas/tool-record'
import { toolErrorBody } from '@/core/tools/tool-errors'
import { TOOL_MODEL_MISSING_ERROR, type ToolMissingModel } from '@/core/tools/tool-types'

import { HttpError } from '../errors'
import { errorResponse, jsonResponse } from '../http'
import { updateTool } from '../repos/tools'

/**
 * 409 response for a typed tool error, or the plain error response otherwise.
 */
export function toolErrorResponse(error: unknown): Response {
  const body = toolErrorBody(error)

  if (isNil(body)) {
    return errorResponse(error)
  }

  return jsonResponse(body, { status: 409 })
}

/**
 * Record id a tool reads its source from, rejecting upload sources.
 */
export function recordSourceId(record: ToolRecord): string {
  if (!isRecordSource(record.source)) {
    throw new HttpError(400, 'This tool works on history records only')
  }

  return record.source.recordId
}

/**
 * Marks a running tool failed because its model pack is missing.
 */
export async function failModelMissing(
  id: string,
  models: readonly ToolMissingModel[],
): Promise<void> {
  await updateTool(id, (current) => {
    if (current.status !== 'running') {
      return null
    }

    return {
      ...current,
      status: 'failed',
      error: { code: TOOL_MODEL_MISSING_ERROR, models: [...models] },
    }
  })
}
