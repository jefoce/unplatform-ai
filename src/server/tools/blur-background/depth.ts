import 'server-only'

import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'
import { z } from 'zod'

import type { BuiltinModel } from '@/core/models/model-schema'

import { HttpError } from '../../errors'
import { findBuiltinModel } from '../../models/manifest'
import { findModelFilePath, isModelInstalled, modelDir } from '../../models/store'
import { isBlurMockMode } from './mock'

const DEPTH_MODEL_ID = 'depth-anything-v2-small'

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
    keep_aspect_ratio: z.boolean().optional(),
  })
  .loose()

interface DepthPreprocessor {
  size: number
  multipleOf: number
  isKeepAspect: boolean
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
 * Defaults from the model card's preprocessor_config.json.
 * https://huggingface.co/onnx-community/depth-anything-v2-small
 */
const DEPTH_DEFAULTS: DepthPreprocessor = { size: 518, multipleOf: 14, isKeepAspect: true }

async function readPreprocessor(model: BuiltinModel): Promise<DepthPreprocessor> {
  const file = path.join(modelDir(model), 'preprocessor_config.json')

  try {
    const text = await fs.readFile(file, 'utf8')
    const parsed = DepthPreprocessorConfigSchema.safeParse(JSON.parse(text))

    if (!parsed.success) {
      return DEPTH_DEFAULTS
    }

    return {
      size: parsed.data.size?.longest_edge ?? DEPTH_DEFAULTS.size,
      multipleOf:
        parsed.data.multiple_of ?? parsed.data.ensure_multiple_of ?? DEPTH_DEFAULTS.multipleOf,
      isKeepAspect: parsed.data.keep_aspect_ratio ?? DEPTH_DEFAULTS.isKeepAspect,
    }
  } catch {
    return DEPTH_DEFAULTS
  }
}

export async function depthAvailability(): Promise<DepthAvailability> {
  if (isBlurMockMode()) {
    return { enabled: true, reason: null }
  }

  const model = findBuiltinModel(DEPTH_MODEL_ID)

  if (isNil(model) || model.role !== 'depth') {
    return { enabled: false, reason: 'The depth model is not available yet' }
  }

  if (!(await isModelInstalled(model))) {
    return { enabled: false, reason: 'Depth Anything V2 Small is not installed' }
  }

  return { enabled: true, reason: null }
}

export async function resolveDepth(): Promise<ResolvedDepth> {
  const availability = await depthAvailability()

  if (!availability.enabled) {
    throw new HttpError(409, availability.reason ?? 'Blur background is unavailable')
  }

  const model = findBuiltinModel(DEPTH_MODEL_ID)

  if (isNil(model)) {
    throw new HttpError(409, 'The depth model is not available yet')
  }

  return {
    model,
    modelPath: await findModelFilePath({ model, suffix: '.onnx' }),
    preprocessor: await readPreprocessor(model),
  }
}
