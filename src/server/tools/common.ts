import 'server-only'

import { isNil } from 'lodash-es'

import { isRecordSource, type ToolOutput, type ToolRecord } from '@/core/schemas/tool-record'
import { toolErrorBody } from '@/core/tools/tool-errors'
import { TOOL_MODEL_MISSING_ERROR, type ToolMissingModel } from '@/core/tools/tool-types'

import { HttpError } from '../errors'
import { resolveMediaRef } from '../fs/media-ref'
import { errorResponse, jsonResponse } from '../http'
import { readEditStack } from '../repos/edit-stacks'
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

export interface PrimaryOutputParams {
  file: string
  width: number
  height: number
  durationSec?: number
}

/**
 * One primary output for a tool record.
 */
export function primaryOutput(params: PrimaryOutputParams): ToolOutput {
  const { file, width, height, durationSec } = params
  const output: ToolOutput = { index: 0, kind: 'image', file, role: 'primary', width, height }

  if (isNil(durationSec)) {
    return output
  }

  return { ...output, kind: 'video', durationSec }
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

export interface VersionOutputsParams {
  recordId: string
  versionId: string
}

/**
 * Outputs of a version a tool just appended.
 */
export async function versionOutputs(params: VersionOutputsParams): Promise<ToolOutput[]> {
  const { recordId, versionId } = params
  const stack = await readEditStack(recordId)

  const version = stack?.versions.find((candidate) => {
    return candidate.id === versionId
  })

  if (isNil(version)) {
    throw new Error('The tool version was not stored')
  }

  const resolved = await resolveMediaRef(version.file.split('/'))

  return [
    primaryOutput({
      file: resolved.absolutePath,
      width: version.width,
      height: version.height,
      durationSec: version.durationSec,
    }),
  ]
}
