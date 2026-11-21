import 'server-only'

import { isNil } from 'lodash-es'

import { GREEN_SCREEN_ALPHA_MIN, GREEN_SCREEN_RGB } from '@/core/constants'
import type { BuiltinModel } from '@/core/models/model-schema'
import {
  DEFAULT_MATTING_FIT,
  DEFAULT_MATTING_KERNEL,
  DEFAULT_MATTING_NORMALIZATION,
  DEFAULT_MODEL_ID_BY_ROLE,
} from '@/core/models/model-types'

import sharp, { SHARP_INPUT_OPTIONS, sharpQueue } from '../../media/sharp'
import { findBuiltinModelForRole } from '../../models/manifest'
import { findModelFilePath, isModelInstalled } from '../../models/store'
import { type MattingExecutor } from '../matting/engine'
import { isMattingMockMode, mockMattingExecutor } from '../matting/mock'
import {
  createMattingSessionExecutor,
  ModelMissingError as MattingModelMissingError,
} from '../matting/session'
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
