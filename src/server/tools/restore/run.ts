import 'server-only'

import { isNil } from 'lodash-es'

import { RESTORE_COLOR_THUMB_PX } from '@/core/constants'
import { isRecordSource } from '@/core/schemas/tool-record'
import { type RestoreKind, type RestoreRequest } from '@/core/tools/restore'
import {
  isGrayThumbnail,
  RESTORE_COLOR_EXISTS_MESSAGE,
  RESTORE_NO_FACES_MESSAGE,
} from '@/core/tools/restore-gate'
import { TOOL_CATALOG } from '@/core/tools/tool-catalog'
import { RestoreToolInputSchema } from '@/core/tools/tool-inputs'
import type { ToolOutput } from '@/core/tools/tool-output'

import { HttpError } from '../../errors'
import { loadTool, updateTool } from '../../repos/tools'
import { setProgress } from '../common'
import { probeSourceMeta } from '../onnx/source-meta'
import { resolveToolSource, type SourceImage } from '../source'
import { type RestoreEngineSet, restoreImage, restoreImageJob, type RestoreResult } from './engine'
import { decodeRgba, resizeRaw, type RgbaImage } from './image'
import {
  isRestoreMockMode,
  mockColorizeExecutor,
  mockDenoiseExecutor,
  mockFaceGenerator,
  mockRestoreDetector,
} from './mock'
import { resolveRestoreModels, type RestoreModels } from './models'
import { createRestoreImageExecutor } from './session'

interface RunRestoreParams {
  request: RestoreRequest
  source: SourceImage
  signal?: AbortSignal
  onProgress?: (percent: number) => void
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

function mockEngines(kind: RestoreKind): RestoreEngineSet {
  if (kind === 'faces') {
    return { detector: mockRestoreDetector, faceGenerator: mockFaceGenerator }
  }

  if (kind === 'denoise') {
    return { denoiser: mockDenoiseExecutor }
  }

  return { colorizer: mockColorizeExecutor }
}

interface RealRestoreParams {
  kind: RestoreKind
  sourceFile: string
  hasAlpha: boolean
  signal?: AbortSignal
  onProgress?: (percent: number) => void
}

function primaryRestorePath(kind: RestoreKind, models: RestoreModels): string {
  if (kind === 'faces') {
    if (isNil(models.faceDetectorPath) || isNil(models.faceGeneratorPath)) {
      throw new HttpError(409, 'The face models are not installed')
    }

    return models.faceDetectorPath
  }

  if (kind === 'denoise') {
    if (isNil(models.denoiserPath)) {
      throw new HttpError(409, 'The denoiser is not installed')
    }

    return models.denoiserPath
  }

  if (isNil(models.colorizerPath)) {
    throw new HttpError(409, 'The colorizer is not installed')
  }

  return models.colorizerPath
}

async function runRealRestore(params: RealRestoreParams): Promise<RestoreResult> {
  const { kind, sourceFile, hasAlpha, signal, onProgress } = params
  const models = await resolveRestoreModels(kind)
  const executor = createRestoreImageExecutor({ modelPath: primaryRestorePath(kind, models) })

  const result = await restoreImageJob({
    sourceFile,
    kind,
    executor,
    hasAlpha,
    models,
    signal,
    onProgress,
  })

  if (kind === 'colorize' && result.isGray !== true) {
    throw new HttpError(409, RESTORE_COLOR_EXISTS_MESSAGE)
  }

  return result
}

/**
 * True when a small thumbnail shows no channel spread worth colorizing.
 * The panel uses the same check to disable the Colorize row.
 */
async function isGrayImage(image: RgbaImage): Promise<boolean> {
  const pixels = Buffer.from(image.data.buffer, image.data.byteOffset, image.data.byteLength)

  const thumb = await resizeRaw({
    data: pixels,
    width: image.width,
    height: image.height,
    channels: 4,
    outWidth: RESTORE_COLOR_THUMB_PX,
    outHeight: RESTORE_COLOR_THUMB_PX,
  })

  return isGrayThumbnail({ data: thumb, channels: 4 })
}

async function assertColorizable(sourceFile: string): Promise<void> {
  const image = await decodeRgba(sourceFile)
  const isGray = await isGrayImage(image)

  if (!isGray) {
    throw new HttpError(409, RESTORE_COLOR_EXISTS_MESSAGE)
  }
}

/**
 * Runs a Restore row and returns its bytes.
 * A faces run with no face returns no bytes and reports the panel outcome.
 */
async function runRestore(params: RunRestoreParams): Promise<RestoreRunResult> {
  const { request, source, signal, onProgress } = params

  if (isRestoreMockMode()) {
    if (request.kind === 'colorize') {
      await assertColorizable(source.file)
    }

    const result = await restoreImage({
      sourceFile: source.file,
      kind: request.kind,
      engines: mockEngines(request.kind),
      hasAlpha: source.hasAlpha,
      signal,
    })

    return finishRestore(result)
  }

  const result = await runRealRestore({
    kind: request.kind,
    sourceFile: source.file,
    hasAlpha: source.hasAlpha,
    signal,
    onProgress,
  })

  return finishRestore(result)
}

function finishRestore(result: RestoreResult): RestoreRunResult {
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

  if (isRecordSource(record.source) && record.source.recordKind !== 'image') {
    throw new HttpError(400, 'Restore works on images only')
  }

  const inputs = RestoreToolInputSchema.parse(record.inputs)

  signal?.throwIfAborted()

  const source = await resolveToolSource({
    record,
    fromVersionId: record.fromVersionId ?? null,
    probe: probeSourceMeta,
    kind: 'image',
    action: TOOL_CATALOG.restore.verb,
  })

  const run = await runRestore({
    request: { kind: inputs.kind },
    source,
    signal,
    onProgress: (percent) => {
      void setProgress({ id, progress: percent })
    },
  })

  signal?.throwIfAborted()

  await updateTool(id, (current) => {
    return { ...current, outcome: run.outcome, message: run.message ?? undefined }
  })

  if (isNil(run.result)) {
    return []
  }

  return [
    {
      data: run.result.data,
      ext: run.result.ext,
      kind: 'image',
      width: run.result.width,
      height: run.result.height,
      hasAlpha: run.result.hasAlpha,
      label: LABEL[inputs.kind],
    },
  ]
}
