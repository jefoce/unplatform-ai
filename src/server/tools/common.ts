import 'server-only'

import { isNil } from 'lodash-es'

import { isRecordSource, type ToolRecord } from '@/core/schemas/tool-record'
import { toolErrorBody } from '@/core/tools/tool-errors'
import { TOOL_MODEL_MISSING_ERROR, type ToolMissingModel } from '@/core/tools/tool-types'

import { errorResponse, jsonResponse } from '../http'
import { updateTool } from '../repos/tools'
import { createProgressThrottle } from './progress-throttle'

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
 * Id that namespaces the run temp files.
 * The source record id, or the tool id for an upload source.
 */
export function toolRunId(record: ToolRecord): string {
  if (isRecordSource(record.source)) {
    return record.source.recordId
  }

  return record.id
}

const progressThrottle = createProgressThrottle()

export interface SetProgressParams {
  id: string
  progress: number
  etaSeconds?: number | null
}

/**
 * Writes a real percent and its ETA while the tool run is still running.
 * At most ten writes a second reach the record, so a tick never floods the UI.
 */
export async function setProgress(params: SetProgressParams): Promise<void> {
  const { id, progress, etaSeconds } = params

  if (!progressThrottle.shouldWrite(id, Date.now())) {
    return
  }

  await updateTool(id, (current) => {
    if (current.status !== 'running') {
      progressThrottle.forget(id)

      return null
    }

    return { ...current, progress, etaSeconds: etaSeconds ?? undefined }
  })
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
