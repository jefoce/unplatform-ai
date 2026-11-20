import 'server-only'

import { isNil } from 'lodash-es'

import { GREEN_SCREEN_ALPHA_MIN, GREEN_SCREEN_RGB } from '@/core/constants'
import { type BuiltinModel, type ModelFile, modelFileName } from '@/core/models/model-schema'

import sharp, { SHARP_INPUT_OPTIONS, sharpQueue } from '../../media/sharp'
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

/**
 * Puts the matte over the green screen.
 * The result is an opaque PNG with no alpha channel.
 */
export async function compositeGreenScreen(data: Buffer): Promise<Buffer> {
  const [r, g, b] = GREEN_SCREEN_RGB

  return sharpQueue.run(async () => {
    const { data: pixels, info } = await sharp(data, SHARP_INPUT_OPTIONS)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true })

    for (let index = 0; index < pixels.length; index += 4) {
      const alpha = pixels[index + 3] ?? 0

      if (alpha < GREEN_SCREEN_ALPHA_MIN) {
        pixels[index] = r
        pixels[index + 1] = g
        pixels[index + 2] = b
      } else {
        const ratio = alpha / 255

        pixels[index] = Math.round((pixels[index] ?? 0) * ratio + r * (1 - ratio))
        pixels[index + 1] = Math.round((pixels[index + 1] ?? 0) * ratio + g * (1 - ratio))
        pixels[index + 2] = Math.round((pixels[index + 2] ?? 0) * ratio + b * (1 - ratio))
      }

      pixels[index + 3] = 255
    }

    return sharp(pixels, {
      raw: { width: info.width, height: info.height, channels: 4 },
    })
      .png()
      .toBuffer()
  })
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
