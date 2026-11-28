import 'server-only'

import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'

import { isOneOf } from '@/core/guards'
import type { EditVersion } from '@/core/schemas/edit-stack'
import { isRecordSource } from '@/core/schemas/tool-record'
import { CLEAN_UP_ENGINES, type CleanUpRequest } from '@/core/tools/clean-up'
import { TOOL_CATALOG } from '@/core/tools/tool-catalog'
import { CleanUpToolInputSchema } from '@/core/tools/tool-inputs'
import type { ToolOutput } from '@/core/tools/tool-output'

import { appendEditVersion } from '../../edits/append-version'
import { editRecordDir, editVersionFileName, editVersionRef } from '../../edits/edit-files'
import { HttpError } from '../../errors'
import { writeFileAtomic } from '../../fs/atomic-file'
import { writeRunTempFile } from '../../jobs/tool-run-outputs'
import { readEditStack } from '../../repos/edit-stacks'
import { loadTool } from '../../repos/tools'
import { recordSourceId } from '../common'
import { readMaskRaw } from '../mask/pixels'
import { decodeMaskDataUrl } from '../mask/upload'
import { resolveToolSource, rootVersion, type SourceImage } from '../source'
import { cleanUpImage, type CleanUpResult } from './engine'
import { type CleanUpEngineId, resolveCleanUpBuiltin } from './engines'
import { isCleanUpMockMode, mockCleanUpExecutor } from './mock'
import { type CleanUpModelKind, createCleanUpExecutor } from './session'

interface RunCleanUpParams {
  request: CleanUpRequest
  signal?: AbortSignal
}

interface CleanUpRun {
  source: SourceImage
  result: CleanUpResult
}

export interface CleanUpRunResult {
  versionId: string
}

const MODEL_KIND: Record<CleanUpEngineId, CleanUpModelKind> = {
  fast: 'migan',
  quality: 'lama',
}

interface BuiltinResultParams {
  sourceFile: string
  mask: Uint8Array
  engine: CleanUpEngineId
  signal?: AbortSignal
}

export async function builtinResult(params: BuiltinResultParams): Promise<CleanUpResult> {
  const { sourceFile, mask, engine, signal } = params

  if (isCleanUpMockMode()) {
    return cleanUpImage({ sourceFile, mask, executor: mockCleanUpExecutor, signal })
  }

  const resolved = await resolveCleanUpBuiltin(engine)

  if (isNil(resolved)) {
    throw new HttpError(409, 'The Clean up model is not installed')
  }

  const executor = createCleanUpExecutor({
    modelPath: resolved.modelPath,
    kind: MODEL_KIND[engine],
  })

  return cleanUpImage({ sourceFile, mask, executor, signal })
}

async function runCleanUp(params: RunCleanUpParams): Promise<CleanUpRun> {
  const { request, signal } = params

  const source = await resolveToolSource({
    record: { source: { recordKind: 'image', recordId: request.recordId } },
    fromVersionId: request.fromVersionId ?? null,
    kind: 'image',
    action: TOOL_CATALOG.clean_up.verb,
  })

  const maskPng = decodeMaskDataUrl(request.mask)
  const mask = await readMaskRaw({ png: maskPng, width: source.width, height: source.height })

  if (!isOneOf(CLEAN_UP_ENGINES, request.engine)) {
    throw new HttpError(400, 'A custom Clean up runs as a custom tool')
  }

  const result = await builtinResult({
    sourceFile: source.file,
    mask,
    engine: request.engine,
    signal,
  })

  signal?.throwIfAborted()

  return { source, result }
}

interface AppendCleanUpVersionParams {
  source: SourceImage
  result: CleanUpResult
}

/**
 * Stores one preview result as a version under the source version.
 * Shared by the queued tool and the preview Apply.
 */
export async function appendCleanUpVersion(
  params: AppendCleanUpVersionParams,
): Promise<CleanUpRunResult> {
  const { source, result } = params
  const stack = await readEditStack(source.recordId)
  let root: EditVersion | null = null

  if (isNil(stack)) {
    root = rootVersion(source)
  }

  const versionId = randomUUID()
  const name = editVersionFileName({ versionId, ext: result.ext })
  const dir = editRecordDir(source.recordId)

  await fs.mkdir(dir, { recursive: true })
  await writeFileAtomic(path.join(dir, name), result.data)

  await appendEditVersion({
    recordId: source.recordId,
    root,
    parentId: source.parentVersionId,
    version: {
      id: versionId,
      parentId: null,
      toolId: 'clean-up',
      file: editVersionRef({ recordId: source.recordId, name }),
      width: result.width,
      height: result.height,
      hasAlpha: result.hasAlpha,
      masks: [],
      label: TOOL_CATALOG.clean_up.label,
      createdAt: new Date().toISOString(),
      status: 'completed',
    },
  })

  return { versionId }
}

export interface RunCleanUpToolParams {
  id: string
  signal?: AbortSignal
}

/**
 * Clean up runner for the tool queue.
 */
export async function runCleanUpTool(params: RunCleanUpToolParams): Promise<ToolOutput[]> {
  const { id, signal } = params
  const record = await loadTool(id)

  if (isNil(record)) {
    throw new HttpError(404, 'Tool not found')
  }

  if (!isRecordSource(record.source) || record.source.recordKind !== 'image') {
    throw new HttpError(400, 'Clean up works on images only')
  }

  const inputs = CleanUpToolInputSchema.parse(record.inputs)

  signal?.throwIfAborted()

  const recordId = recordSourceId(record)

  const { result } = await runCleanUp({
    request: {
      recordId,
      fromVersionId: record.fromVersionId ?? undefined,
      engine: inputs.engine,
      mask: inputs.mask,
    },
    signal,
  })

  const file = await writeRunTempFile({ recordId, ext: result.ext, data: result.data })

  return [
    {
      file,
      kind: 'image',
      width: result.width,
      height: result.height,
      hasAlpha: result.hasAlpha,
      label: TOOL_CATALOG.clean_up.label,
    },
  ]
}
