import 'server-only'

import { isNil } from 'lodash-es'

import { ModelMissingError } from '@/core/tools/tool-errors'

import { HttpError } from '../../errors'
import { findBuiltinModel } from '../../models/manifest'
import { findModelFilePath, isModelInstalled } from '../../models/store'

const SMOOTH_MOTION_MODEL_ID = 'rife-4'

const NOT_AVAILABLE = 'This Smooth motion model is not available yet'

export async function resolveRifeModelPath(): Promise<string> {
  const model = findBuiltinModel(SMOOTH_MOTION_MODEL_ID)

  if (isNil(model)) {
    throw new HttpError(409, NOT_AVAILABLE)
  }

  if (!(await isModelInstalled(model))) {
    throw new ModelMissingError([model.id])
  }

  return findModelFilePath({ model, suffix: '.onnx' })
}
