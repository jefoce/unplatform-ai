import 'server-only'

import { isNil } from 'lodash-es'

import { type RESTORE_KINDS } from '@/core/tools/restore'

import { HttpError } from '../../errors'
import { findBuiltinModel } from '../../models/manifest'
import { findModelFilePath, isModelInstalled } from '../../models/store'
import { isRestoreMockMode } from './mock'

export type RestoreKind = (typeof RESTORE_KINDS)[number]

const RESTORE_MODEL_IDS = {
  faces: 'gfpgan-1-4',
  faceDetect: 'yunet',
  denoise: 'nafnet-sidd',
  colorize: 'ddcolor-tiny',
} as const

const NOT_AVAILABLE = 'This Restore model is not available yet'

export interface RestoreAvailability {
  enabled: boolean
  reason: string | null
}

export interface RestoreAvailabilityRows {
  faces: RestoreAvailability
  denoise: RestoreAvailability
  colorize: RestoreAvailability
}

async function isInstalled(modelId: string): Promise<boolean> {
  if (isRestoreMockMode()) {
    return true
  }

  const model = findBuiltinModel(modelId)

  if (isNil(model)) {
    return false
  }

  return isModelInstalled(model)
}

export async function restoreAvailability(): Promise<RestoreAvailabilityRows> {
  const hasFaceModel = await isInstalled(RESTORE_MODEL_IDS.faces)
  const hasDetector = await isInstalled(RESTORE_MODEL_IDS.faceDetect)
  const hasDenoiser = await isInstalled(RESTORE_MODEL_IDS.denoise)
  const hasColorizer = await isInstalled(RESTORE_MODEL_IDS.colorize)
  const hasFaces = hasFaceModel && hasDetector
  let facesReason: string | null = null
  let denoiseReason: string | null = null
  let colorizeReason: string | null = null

  if (!hasFaces) {
    facesReason = 'GFPGAN 1.4 or YuNet is not installed'
  }

  if (!hasDenoiser) {
    denoiseReason = 'NAFNet SIDD is not installed'
  }

  if (!hasColorizer) {
    colorizeReason = 'DDColor tiny is not installed'
  }

  return {
    faces: { enabled: hasFaces, reason: facesReason },
    denoise: { enabled: hasDenoiser, reason: denoiseReason },
    colorize: { enabled: hasColorizer, reason: colorizeReason },
  }
}

export function restoreRowAvailability(
  rows: RestoreAvailabilityRows,
  kind: RestoreKind,
): RestoreAvailability {
  if (kind === 'faces') {
    return rows.faces
  }

  if (kind === 'denoise') {
    return rows.denoise
  }

  return rows.colorize
}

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
