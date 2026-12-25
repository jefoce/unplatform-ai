import 'server-only'

import { randomUUID } from 'node:crypto'

import { isNil } from 'lodash-es'

import type { ToolRecord } from '@/core/schemas/tool-record'
import type { CleanUpEngineId } from '@/core/tools/clean-up'
import {
  type CleanUpApplyRequest,
  type CleanUpApplyResponse,
  CleanUpApplyResponseSchema,
} from '@/core/tools/clean-up-preview'
import { TOOL_CATALOG } from '@/core/tools/tool-catalog'

import { HttpError } from '../errors'
import { originalVersion, type SourceVersionResult } from '../jobs/tool-item-build'
import { buildImage } from '../jobs/tool-item-image'
import { getUpload } from '../repos/uploads'
import { applyCleanUpWorking } from '../tools/clean-up/preview'
import {
  cleanUpSourceOfSession,
  type CleanUpWorking,
  readCleanUpWorking,
  removeCleanUpSession,
} from '../tools/clean-up/temp'

interface ApplyUploadPreviewParams {
  working: CleanUpWorking
  engine: CleanUpEngineId
}

/**
 * Saves a preview result on an upload as a new two-version item.
 */
export async function applyUploadPreview(
  params: ApplyUploadPreviewParams,
): Promise<CleanUpApplyResponse> {
  const { working, engine } = params
  const uploadId = working.session.sourceUploadId ?? null

  if (isNil(uploadId)) {
    throw new HttpError(400, 'Clean up needs a saved image')
  }

  const upload = await getUpload(uploadId)

  if (isNil(upload)) {
    throw new HttpError(404, 'Upload not found')
  }

  const now = new Date().toISOString()
  const recordId = randomUUID()

  const record: ToolRecord = {
    id: recordId,
    createdAt: now,
    updatedAt: now,
    role: 'clean_up',
    engine: 'builtin',
    source: { uploadId },
    origin: { kind: 'tool', tool: 'clean_up', options: {} },
    destination: 'new-item',
    inputs: { engine, maskId: working.sessionId },
    status: 'completed',
    cost: { currency: 'USD', estimatedUsd: 0, actualUsd: null, priceSource: 'unknown' },
    outputs: [],
  }

  const versions: SourceVersionResult = {
    kind: 'image',
    sourceRecordId: null,
    upload,
    parent: originalVersion({ source: cleanUpSourceOfSession(working.session) }),
    parentNumber: null,
    resultPath: working.file,
    result: {
      id: randomUUID(),
      parentId: null,
      toolId: recordId,
      file: working.file,
      width: working.result.width,
      height: working.result.height,
      hasAlpha: working.result.hasAlpha,
      label: TOOL_CATALOG.clean_up.label,
      createdAt: now,
      status: 'completed',
    },
  }

  const item = await buildImage({ record, versions })

  return CleanUpApplyResponseSchema.parse({ recordId: item.recordId })
}

interface ApplyPreviewParams {
  request: CleanUpApplyRequest
  signal?: AbortSignal
}

/**
 * Stores the visible preview result, then drops its working folder.
 * A saved image gets one more version. An upload becomes a new item.
 */
export async function applyCleanUpPreview(
  params: ApplyPreviewParams,
): Promise<CleanUpApplyResponse> {
  const { request, signal } = params

  signal?.throwIfAborted()

  const working = await readCleanUpWorking(request.workingToken)

  if (isNil(working)) {
    throw new HttpError(404, 'Preview not found')
  }

  if (working.session.recordId !== '') {
    return applyCleanUpWorking({ working, signal })
  }

  const response = await applyUploadPreview({ working, engine: request.engine ?? 'fast' })

  await removeCleanUpSession(working.sessionId)

  return response
}
