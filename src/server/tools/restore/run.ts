import 'server-only'

import { isNil } from 'lodash-es'

import { isRecordSource } from '@/core/schemas/tool-record'
import { type RestoreKind, type RestoreRequest } from '@/core/tools/restore'
import { RESTORE_COLOR_EXISTS_MESSAGE, RESTORE_NO_FACES_MESSAGE } from '@/core/tools/restore-gate'
import { TOOL_CATALOG } from '@/core/tools/tool-catalog'
import { RestoreToolInputSchema } from '@/core/tools/tool-inputs'
import type { ToolOutput } from '@/core/tools/tool-output'

import { HttpError } from '../../errors'
import { writeRunTempFile } from '../../jobs/tool-run-outputs'
import { loadTool, updateTool } from '../../repos/tools'
import { recordSourceId } from '../common'
import { resolveToolSource } from '../source'
import { isGrayImage } from './colorize'
import { type RestoreEngineSet, restoreImage, type RestoreResult } from './engine'
import { decodeRgba } from './image'
import {
  isRestoreMockMode,
  mockColorizeExecutor,
  mockDenoiseExecutor,
  mockFaceGenerator,
  mockRestoreDetector,
} from './mock'
import { resolveRestoreModels } from './models'
import { createColorizer, createDenoiser, createFaceDetector, createFaceGenerator } from './session'

interface RunRestoreParams {
  request: RestoreRequest
  signal?: AbortSignal
}

interface RestoreRunResult {
  result: RestoreResult | null
  outcome: 'restored' | 'no-faces'
  message: string | null
}

const LABEL: Record<RestoreKind, string> = {
  faces: 'Restore faces',
  denoise: 'Denoise',
  colorize: 'Colorize',
}

async function realEngines(kind: RestoreKind): Promise<RestoreEngineSet> {
  const models = await resolveRestoreModels(kind)

  if (kind === 'faces') {
    const { faceDetectorPath, faceGeneratorPath } = models

    if (isNil(faceDetectorPath) || isNil(faceGeneratorPath)) {
      throw new HttpError(409, 'The face models are not installed')
    }

    return {
      detector: createFaceDetector({ modelPath: faceDetectorPath }),
      faceGenerator: createFaceGenerator({ modelPath: faceGeneratorPath }),
    }
  }

  if (kind === 'denoise') {
    if (isNil(models.denoiserPath)) {
      throw new HttpError(409, 'The denoiser is not installed')
    }

    return { denoiser: createDenoiser({ modelPath: models.denoiserPath }) }
  }

  if (isNil(models.colorizerPath)) {
    throw new HttpError(409, 'The colorizer is not installed')
  }

  return { colorizer: createColorizer({ modelPath: models.colorizerPath }) }
}

function mockEngines(kind: RestoreKind): RestoreEngineSet {
  if (kind === 'faces') {
    return { detector: mockRestoreDetector, faceGenerator: mockFaceGenerator }
  }

  if (kind === 'denoise') {
    return { denoiser: mockDenoiseExecutor }
  }

  return { colorizer: mockColorizeExecutor }
}

async function enginesFor(kind: RestoreKind): Promise<RestoreEngineSet> {
  if (isRestoreMockMode()) {
    return mockEngines(kind)
  }

  return realEngines(kind)
}

async function assertColorizable(sourceFile: string): Promise<void> {
  const image = await decodeRgba(sourceFile)
  const isGray = await isGrayImage({ image })

  if (!isGray) {
    throw new HttpError(409, RESTORE_COLOR_EXISTS_MESSAGE)
  }
}

/**
 * Runs a Restore row and returns its bytes.
 * A faces run with no face returns no bytes and reports the panel outcome.
 */
async function runRestore(params: RunRestoreParams): Promise<RestoreRunResult> {
  const { request, signal } = params

  const source = await resolveToolSource({
    record: { source: { recordKind: 'image', recordId: request.recordId } },
    fromVersionId: request.fromVersionId ?? null,
    kind: 'image',
    action: TOOL_CATALOG.restore.verb,
  })

  if (request.kind === 'colorize') {
    await assertColorizable(source.file)
  }

  const engines = await enginesFor(request.kind)

  const result = await restoreImage({
    sourceFile: source.file,
    kind: request.kind,
    engines,
    hasAlpha: source.hasAlpha,
    signal,
  })

  if (result.isNoFaces) {
    return { result: null, outcome: 'no-faces', message: RESTORE_NO_FACES_MESSAGE }
  }

  return { result, outcome: 'restored', message: null }
}

export interface RunRestoreToolParams {
  id: string
  signal?: AbortSignal
}

/**
 * Restore runner for the tool queue.
 * Stores the panel outcome on the record, including a faces run that finds nothing.
 */
export async function runRestoreTool(params: RunRestoreToolParams): Promise<ToolOutput[]> {
  const { id, signal } = params
  const record = await loadTool(id)

  if (isNil(record)) {
    throw new HttpError(404, 'Tool not found')
  }

  if (!isRecordSource(record.source) || record.source.recordKind !== 'image') {
    throw new HttpError(400, 'Restore works on images only')
  }

  const recordId = recordSourceId(record)
  const inputs = RestoreToolInputSchema.parse(record.inputs)

  signal?.throwIfAborted()

  const run = await runRestore({
    request: {
      recordId,
      fromVersionId: record.fromVersionId ?? undefined,
      kind: inputs.kind,
    },
    signal,
  })

  signal?.throwIfAborted()

  await updateTool(id, (current) => {
    return { ...current, outcome: run.outcome, message: run.message ?? undefined }
  })

  if (isNil(run.result)) {
    return []
  }

  const file = await writeRunTempFile({ recordId, ext: run.result.ext, data: run.result.data })

  return [
    {
      file,
      kind: 'image',
      width: run.result.width,
      height: run.result.height,
      hasAlpha: run.result.hasAlpha,
      label: LABEL[inputs.kind],
    },
  ]
}
