import 'server-only'

import { isNil } from 'lodash-es'

import { HttpError } from '../../errors'
import { findBuiltinModel } from '../../models/manifest'
import { findModelFilePath, isModelInstalled } from '../../models/store'
import { isSmoothMotionMockMode } from './mock'

const SMOOTH_MOTION_MODEL_ID = 'rife-4'

export interface SmoothMotionAvailability {
  enabled: boolean
  reason: string | null
}

const NOT_AVAILABLE = 'RIFE 4 is not installed'

export async function smoothMotionAvailability(): Promise<SmoothMotionAvailability> {
  if (isSmoothMotionMockMode()) {
    return { enabled: true, reason: null }
  }

  const model = findBuiltinModel(SMOOTH_MOTION_MODEL_ID)

  if (isNil(model)) {
    return { enabled: false, reason: NOT_AVAILABLE }
  }

  const isInstalled = await isModelInstalled(model)

  if (!isInstalled) {
    return { enabled: false, reason: NOT_AVAILABLE }
  }

  return { enabled: true, reason: null }
}

export async function resolveRifeModelPath(): Promise<string> {
  const model = findBuiltinModel(SMOOTH_MOTION_MODEL_ID)

  if (isNil(model)) {
    throw new HttpError(409, NOT_AVAILABLE)
  }

  return findModelFilePath({ model, suffix: '.onnx' })
}
