import 'server-only'

import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'
import { z } from 'zod'

import type { BuiltinModel } from '@/core/models/model-schema'

import { HttpError } from '../../errors'
import { listBuiltinModels } from '../../models/manifest'
import { findModelFilePath, isModelInstalled, modelDir } from '../../models/store'
import { isBlurMockMode } from './mock'

export const PREFERRED_DEPTH_MODEL_ID = 'depth-anything-3-small'

const NOT_AVAILABLE = 'The depth model is not available yet'
const NOT_INSTALLED = 'Depth Anything V3 Small is not installed'
const PREPROCESSOR_ERROR = 'The depth model preprocessor config is missing or incomplete'

const LongestEdgeConfigSchema = z
  .object({
    longest_edge: z.number().int().positive().optional(),
  })
  .loose()

const DepthPreprocessorConfigSchema = z
  .object({
    size: LongestEdgeConfigSchema.optional(),
    multiple_of: z.number().int().positive().optional(),
    ensure_multiple_of: z.number().int().positive().optional(),
    resample: z.number().int().min(0).max(5).optional(),
    image_mean: z.array(z.number()).length(3).optional(),
    image_std: z.array(z.number()).length(3).optional(),
  })
  .loose()

interface DepthPreprocessor {
  size: number
  multipleOf: number
  resample: number
  mean: readonly number[]
  std: readonly number[]
}

export interface DepthAvailability {
  enabled: boolean
  reason: string | null
}

export interface ResolvedDepth {
  model: BuiltinModel
  modelPath: string
  preprocessor: DepthPreprocessor
}

/**
 * Picks the DA3 pack when the manifest lists it.
 * Null when the row is absent, so the tool stays disabled.
 */
export function pickDepthModel(models: readonly BuiltinModel[]): BuiltinModel | null {
  const model = models.find((entry) => {
    return entry.id === PREFERRED_DEPTH_MODEL_ID && entry.role === 'depth'
  })

  return model ?? null
}

function toPreprocessor(config: z.infer<typeof DepthPreprocessorConfigSchema>): DepthPreprocessor {
  const size = config.size?.longest_edge
  const multipleOf = config.multiple_of ?? config.ensure_multiple_of
  const { resample, image_mean: mean, image_std: std } = config

  if (isNil(size) || isNil(multipleOf) || isNil(resample) || isNil(mean) || isNil(std)) {
    throw new HttpError(409, PREPROCESSOR_ERROR)
  }

  return { size, multipleOf, resample, mean, std }
}

async function readPreprocessor(model: BuiltinModel): Promise<DepthPreprocessor> {
  const file = path.join(modelDir(model), 'preprocessor_config.json')

  try {
    const text = await fs.readFile(file, 'utf8')
    const parsed = DepthPreprocessorConfigSchema.safeParse(JSON.parse(text))

    if (!parsed.success) {
      throw new HttpError(409, PREPROCESSOR_ERROR)
    }

    return toPreprocessor(parsed.data)
  } catch (error) {
    if (error instanceof HttpError) {
      throw error
    }

    throw new HttpError(409, PREPROCESSOR_ERROR)
  }
}

export async function depthAvailability(): Promise<DepthAvailability> {
  if (isBlurMockMode()) {
    return { enabled: true, reason: null }
  }

  const model = pickDepthModel(listBuiltinModels())

  if (isNil(model)) {
    return { enabled: false, reason: NOT_AVAILABLE }
  }

  if (!(await isModelInstalled(model))) {
    return { enabled: false, reason: NOT_INSTALLED }
  }

  return { enabled: true, reason: null }
}

export async function resolveDepth(): Promise<ResolvedDepth> {
  const availability = await depthAvailability()

  if (!availability.enabled) {
    throw new HttpError(409, availability.reason ?? 'Blur background is unavailable')
  }

  const model = pickDepthModel(listBuiltinModels())

  if (isNil(model)) {
    throw new HttpError(409, NOT_AVAILABLE)
  }

  return {
    model,
    modelPath: await findModelFilePath({ model, suffix: '.onnx' }),
    preprocessor: await readPreprocessor(model),
  }
}
