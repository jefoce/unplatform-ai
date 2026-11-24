import 'server-only'

import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil, isString } from 'lodash-es'

import type { EditVersion } from '@/core/schemas/edit-stack'
import type { ToolRecordSource } from '@/core/schemas/tool-record'
import type { CleanUpRequest } from '@/core/tools/clean-up'

import { appendEditVersion } from '../../edits/append-version'
import { editRecordDir, editVersionFileName, editVersionRef } from '../../edits/edit-files'
import { HttpError } from '../../errors'
import { writeFileAtomic } from '../../fs/atomic-file'
import { readEditStack } from '../../repos/edit-stacks'
import { readMaskRaw } from '../mask/pixels'
import { decodeMaskDataUrl } from '../mask/upload'
import { resolveSource, rootVersion } from '../source'
import { runCustomCleanUp } from './custom'
import { cleanUpImage, type CleanUpResult } from './engine'
import { type CleanUpEngineId, resolveCleanUpBuiltin } from './engines'
import { isCleanUpMockMode, mockCleanUpExecutor } from './mock'
import { type CleanUpModelKind, createCleanUpExecutor } from './session'

export interface RunCleanUpParams {
  request: CleanUpRequest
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
}

async function builtinResult(params: BuiltinResultParams): Promise<CleanUpResult> {
  const { sourceFile, mask, engine } = params

  if (isCleanUpMockMode()) {
    return cleanUpImage({ sourceFile, mask, executor: mockCleanUpExecutor })
  }

  const resolved = await resolveCleanUpBuiltin(engine)

  if (isNil(resolved)) {
    throw new HttpError(409, 'The Clean up model is not installed')
  }

  const executor = createCleanUpExecutor({
    modelPath: resolved.modelPath,
    kind: MODEL_KIND[engine],
  })

  return cleanUpImage({ sourceFile, mask, executor })
}

export async function runCleanUp(params: RunCleanUpParams): Promise<CleanUpRunResult> {
  const { request } = params

  const record: ToolRecordSource = { recordKind: 'image', recordId: request.recordId }

  if (!isNil(request.fromVersionId)) {
    record.outputId = request.fromVersionId
  }

  const source = await resolveSource(record, 'Clean up')

  const maskPng = decodeMaskDataUrl(request.mask)
  const mask = await readMaskRaw({ png: maskPng, width: source.width, height: source.height })

  let result: CleanUpResult

  if (isString(request.engine)) {
    result = await builtinResult({ sourceFile: source.file, mask, engine: request.engine })
  } else {
    result = await runCustomCleanUp({
      sourceFile: source.file,
      maskPng,
      modelId: request.engine.custom,
    })
  }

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
      label: 'Clean up',
      createdAt: new Date().toISOString(),
      status: 'completed',
    },
  })

  return { versionId }
}
