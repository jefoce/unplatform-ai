import 'server-only'

import { isNil } from 'lodash-es'

import { HttpError } from '../../errors'
import { findBuiltinModel } from '../../models/manifest'
import { findModelFilePath } from '../../models/store'

const SMOOTH_MOTION_MODEL_ID = 'rife-4'

const NOT_AVAILABLE = 'RIFE 4 is not installed'

export async function resolveRifeModelPath(): Promise<string> {
  const model = findBuiltinModel(SMOOTH_MOTION_MODEL_ID)

  if (isNil(model)) {
    throw new HttpError(409, NOT_AVAILABLE)
  }

  return findModelFilePath({ model, suffix: '.onnx' })
}
