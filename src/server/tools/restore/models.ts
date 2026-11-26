import 'server-only'

import { isNil } from 'lodash-es'

import { type RESTORE_KINDS } from '@/core/tools/restore'
import { ModelMissingError } from '@/core/tools/tool-errors'

import { HttpError } from '../../errors'
import { findBuiltinModel } from '../../models/manifest'
import { findModelFilePath, isModelInstalled } from '../../models/store'

export type RestoreKind = (typeof RESTORE_KINDS)[number]

const RESTORE_MODEL_IDS = {
  faces: 'gfpgan-1-4',
  faceDetect: 'yunet',
  denoise: 'nafnet-sidd',
  colorize: 'ddcolor-tiny',
} as const

const NOT_AVAILABLE = 'This Restore model is not available yet'

async function installedPaths(modelIds: readonly string[]): Promise<string[]> {
  const missing: string[] = []
  const paths: string[] = []

  for (const modelId of modelIds) {
    const model = findBuiltinModel(modelId)

    if (isNil(model)) {
      throw new HttpError(409, NOT_AVAILABLE)
    }

    if (!(await isModelInstalled(model))) {
      missing.push(model.id)
      continue
    }

    paths.push(await findModelFilePath({ model, suffix: '.onnx' }))
  }

  if (missing.length > 0) {
    throw new ModelMissingError(missing)
  }

  return paths
}

/**
 * Loads the installed models behind one Restore row.
 * The faces row needs both the detector and the restorer.
 */
export async function resolveRestoreModels(kind: RestoreKind): Promise<RestoreModels> {
  if (kind === 'faces') {
    const [faceDetectorPath, faceGeneratorPath] = await installedPaths([
      RESTORE_MODEL_IDS.faceDetect,
      RESTORE_MODEL_IDS.faces,
    ])

    return { faceDetectorPath, faceGeneratorPath }
  }

  if (kind === 'denoise') {
    const [denoiserPath] = await installedPaths([RESTORE_MODEL_IDS.denoise])

    return { denoiserPath }
  }

  const [colorizerPath] = await installedPaths([RESTORE_MODEL_IDS.colorize])

  return { colorizerPath }
}

export interface RestoreModels {
  faceDetectorPath?: string
  faceGeneratorPath?: string
  denoiserPath?: string
  colorizerPath?: string
}
