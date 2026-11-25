import 'server-only'

import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'

import type { EditVersion } from '@/core/schemas/edit-stack'
import type { ToolRecordSource } from '@/core/schemas/tool-record'
import type { RestoreRequest } from '@/core/tools/restore'
import { RESTORE_COLOR_EXISTS_MESSAGE, RESTORE_NO_FACES_MESSAGE } from '@/core/tools/restore-gate'

import { appendEditVersion } from '../../edits/append-version'
import { editRecordDir, editVersionFileName, editVersionRef } from '../../edits/edit-files'
import { HttpError } from '../../errors'
import { writeFileAtomic } from '../../fs/atomic-file'
import { readEditStack } from '../../repos/edit-stacks'
import { resolveSource, rootVersion, type SourceImage } from '../source'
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
import { resolveRestoreModels, type RestoreKind } from './models'
import { createColorizer, createDenoiser, createFaceDetector, createFaceGenerator } from './session'

export interface RunRestoreParams {
  request: RestoreRequest
}

export interface RestoreRunResult {
  versionId: string | null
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

async function version(params: VersionParams): Promise<string> {
  const { source, result, kind } = params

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
      toolId: 'restore',
      file: editVersionRef({ recordId: source.recordId, name }),
      width: result.width,
      height: result.height,
      hasAlpha: result.hasAlpha,
      masks: [],
      label: LABEL[kind],
      createdAt: new Date().toISOString(),
      status: 'completed',
    },
  })

  return versionId
}

interface VersionParams {
  source: SourceImage
  result: RestoreResult
  kind: RestoreKind
}

/**
 * Runs a Restore row and appends its version.
 * A faces run with no face adds no version and reports the panel outcome.
 */
export async function runRestore(params: RunRestoreParams): Promise<RestoreRunResult> {
  const { request } = params
  const record: ToolRecordSource = { recordKind: 'image', recordId: request.recordId }

  if (!isNil(request.fromVersionId)) {
    record.outputId = request.fromVersionId
  }

  const source = await resolveSource(record, 'Restore')

  if (request.kind === 'colorize') {
    await assertColorizable(source.file)
  }

  const engines = await enginesFor(request.kind)

  const result = await restoreImage({
    sourceFile: source.file,
    kind: request.kind,
    engines,
    hasAlpha: source.hasAlpha,
  })

  if (result.isNoFaces) {
    return { versionId: null, outcome: 'no-faces', message: RESTORE_NO_FACES_MESSAGE }
  }

  const versionId = await version({ source, result, kind: request.kind })

  return { versionId, outcome: 'restored', message: null }
}
