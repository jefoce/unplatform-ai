import 'server-only'

import { isNil } from 'lodash-es'

import {
  DEFAULT_MATTING_FIT,
  DEFAULT_MATTING_KERNEL,
  DEFAULT_MATTING_NORMALIZATION,
} from '@/core/models/model-constants'
import type { BuiltinModel } from '@/core/models/model-schema'
import { DEFAULT_MODEL_ID_BY_ROLE } from '@/core/models/model-types'

import { findBuiltinModelForRole } from '../../models/manifest'
import { findModelFilePath, isModelInstalled } from '../../models/store'
import { isMattingMockMode, mockMattingExecutor } from '../matting/mock'
import {
  createMattingSessionExecutor,
  ModelMissingError as MattingModelMissingError,
} from '../matting/session'
import type { MattingExecutor } from '../matting/types'
import { type TileExecutor } from '../upscale/engine'
import { isUpscaleMockMode, mockExecutor } from '../upscale/mock'
import {
  createRealEsrExecutor,
  ModelMissingError as UpscaleModelMissingError,
} from '../upscale/realesr'

async function upscaleModel(modelId: string | null): Promise<BuiltinModel> {
  const requestedId = modelId ?? DEFAULT_MODEL_ID_BY_ROLE.upscale
  const model = findBuiltinModelForRole({ role: 'upscale', modelId })

  if (isNil(model)) {
    throw new UpscaleModelMissingError(requestedId)
  }

  if (!(await isModelInstalled(model))) {
    throw new UpscaleModelMissingError(model.id)
  }

  return model
}

async function mattingModel(modelId: string | null): Promise<BuiltinModel> {
  const requestedId = modelId ?? DEFAULT_MODEL_ID_BY_ROLE.matting
  const model = findBuiltinModelForRole({ role: 'matting', modelId })

  if (isNil(model)) {
    throw new MattingModelMissingError(requestedId)
  }

  if (!(await isModelInstalled(model))) {
    throw new MattingModelMissingError(model.id)
  }

  return model
}

export async function createUpscaleExecutor(modelId: string | null): Promise<TileExecutor> {
  if (isUpscaleMockMode()) {
    return mockExecutor
  }

  const model = await upscaleModel(modelId)

  return createRealEsrExecutor({
    modelPath: await findModelFilePath({ model, suffix: '.onnx' }),
  })
}

export async function createMattingExecutor(modelId: string | null): Promise<MattingExecutor> {
  if (isMattingMockMode()) {
    return mockMattingExecutor
  }

  const model = await mattingModel(modelId)

  return createMattingSessionExecutor({
    modelPath: await findModelFilePath({ model, suffix: '.onnx' }),
    normalization: model.mattingNormalization ?? DEFAULT_MATTING_NORMALIZATION,
    fit: model.mattingFit ?? DEFAULT_MATTING_FIT,
    kernel: model.mattingKernel ?? DEFAULT_MATTING_KERNEL,
  })
}
