import 'server-only'

import { isNil } from 'lodash-es'

import { type RESTORE_KINDS } from '@/core/tools/restore'

import { HttpError } from '../../errors'
import { findBuiltinModel } from '../../models/manifest'
import { findModelFilePath } from '../../models/store'

export type RestoreKind = (typeof RESTORE_KINDS)[number]

const RESTORE_MODEL_IDS = {
  faces: 'gfpgan-1-4',
  faceDetect: 'yunet',
  denoise: 'nafnet-sidd',
  colorize: 'ddcolor-tiny',
} as const

const NOT_AVAILABLE = 'This Restore model is not available yet'

async function modelPathFor(modelId: string): Promise<string> {
  const model = findBuiltinModel(modelId)

  if (isNil(model)) {
    throw new HttpError(409, NOT_AVAILABLE)
  }

  return findModelFilePath({ model, suffix: '.onnx' })
}

/**
 * Loads the installed models behind one Restore row.
 * The faces row needs both the detector and the restorer.
 */
export async function resolveRestoreModels(kind: RestoreKind): Promise<RestoreModels> {
  if (kind === 'faces') {
    return {
      faceDetectorPath: await modelPathFor(RESTORE_MODEL_IDS.faceDetect),
      faceGeneratorPath: await modelPathFor(RESTORE_MODEL_IDS.faces),
    }
  }

  if (kind === 'denoise') {
    return { denoiserPath: await modelPathFor(RESTORE_MODEL_IDS.denoise) }
  }

  return { colorizerPath: await modelPathFor(RESTORE_MODEL_IDS.colorize) }
}

export interface RestoreModels {
  faceDetectorPath?: string
  faceGeneratorPath?: string
  denoiserPath?: string
  colorizerPath?: string
}
