import 'server-only'

import { isNil } from 'lodash-es'

import { type BuiltinModel, type ModelFile, modelFileName } from '@/core/models/model-schema'

import { listBuiltinModels } from '../../models/manifest'
import { isModelInstalled, modelFilePath } from '../../models/store'
import { type MattingExecutor } from '../matting/engine'
import { isMattingMockMode, mockMattingExecutor } from '../matting/mock'
import { createRmbgExecutor, ModelMissingError as MattingModelMissingError } from '../matting/rmbg'
import { type TileExecutor } from '../upscale/engine'
import { isUpscaleMockMode, mockExecutor } from '../upscale/mock'
import {
  createRealEsrExecutor,
  ModelMissingError as UpscaleModelMissingError,
} from '../upscale/realesr'

function onnxFile(model: BuiltinModel): ModelFile {
  const file = model.files.find((item) => {
    return modelFileName(item.path).endsWith('.onnx')
  })

  if (isNil(file)) {
    throw new Error(`Model ${model.id} has no ONNX file`)
  }

  return file
}

async function upscaleModel(): Promise<BuiltinModel> {
  const model = listBuiltinModels().find((item) => {
    return item.toolRole === 'upscale'
  })

  if (isNil(model)) {
    throw new Error(`No upscale model in the builtin manifest`)
  }

  if (!(await isModelInstalled(model))) {
    throw new UpscaleModelMissingError()
  }

  return model
}

async function mattingModel(): Promise<BuiltinModel> {
  const model = listBuiltinModels().find((item) => {
    return item.toolRole === 'remove_background'
  })

  if (isNil(model)) {
    throw new Error('No remove_background model in the builtin manifest')
  }

  if (!(await isModelInstalled(model))) {
    throw new MattingModelMissingError()
  }

  return model
}

export async function createUpscaleExecutor(): Promise<TileExecutor> {
  if (isUpscaleMockMode()) {
    return mockExecutor
  }

  const model = await upscaleModel()

  return createRealEsrExecutor({
    modelPath: modelFilePath({ model, file: onnxFile(model) }),
  })
}

export async function createMattingExecutor(): Promise<MattingExecutor> {
  if (isMattingMockMode()) {
    return mockMattingExecutor
  }

  const model = await mattingModel()

  return createRmbgExecutor({
    modelPath: modelFilePath({ model, file: onnxFile(model) }),
  })
}
