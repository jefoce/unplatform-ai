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
export const FALLBACK_DEPTH_MODEL_ID = 'depth-anything-v2-small'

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
    resample: z.number().int().min(0).max(5).optional(),
    image_mean: z.array(z.number()).length(3).optional(),
    image_std: z.array(z.number()).length(3).optional(),
  })
  .loose()

interface DepthPreprocessor {
  size: number
  multipleOf: number
  isKeepAspect: boolean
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
  isFallback: boolean
}

export interface DepthModelChoice {
  model: BuiltinModel
  isFallback: boolean
}

/**
 * Picks the DA3 pack when it is installed, then the V2 pack.
 * Both ids stay out of the tool list until their archives are resolved.
 */
export function pickDepthModel(models: readonly BuiltinModel[]): DepthModelChoice | null {
  const preferred = models.find((model) => {
    return model.id === PREFERRED_DEPTH_MODEL_ID && model.role === 'depth'
  })

  if (!isNil(preferred)) {
    return { model: preferred, isFallback: false }
  }

  const fallback = models.find((model) => {
    return model.id === FALLBACK_DEPTH_MODEL_ID && model.role === 'depth'
  })

  if (isNil(fallback)) {
    return null
  }

  return { model: fallback, isFallback: true }
}

/**
 * V2 preprocessor values from the card and its preprocessor_config.json.
 * https://huggingface.co/onnx-community/depth-anything-v2-small
 * Unverified here: resample 3 (bicubic) and the ImageNet mean and std.
 */
const DEPTH_DEFAULTS: DepthPreprocessor = {
  size: 518,
  multipleOf: 14,
  isKeepAspect: true,
  resample: 3,
  mean: [0.485, 0.456, 0.406],
  std: [0.229, 0.224, 0.225],
}

let hasLoggedDepthFallback = false
let hasLoggedDepthDefaults = false

function logDepthFallbackOnce(): void {
  if (hasLoggedDepthFallback) {
    return
  }

  hasLoggedDepthFallback = true
  console.log(`using ${FALLBACK_DEPTH_MODEL_ID}`)
}

function logDepthDefaultsOnce(): void {
  if (hasLoggedDepthDefaults) {
    return
  }

  hasLoggedDepthDefaults = true
  console.log(`using ${FALLBACK_DEPTH_MODEL_ID} preprocessor defaults`)
}

function toPreprocessor(config: z.infer<typeof DepthPreprocessorConfigSchema>): DepthPreprocessor {
  return {
    size: config.size?.longest_edge ?? DEPTH_DEFAULTS.size,
    multipleOf: config.multiple_of ?? config.ensure_multiple_of ?? DEPTH_DEFAULTS.multipleOf,
    isKeepAspect: config.keep_aspect_ratio ?? DEPTH_DEFAULTS.isKeepAspect,
    resample: config.resample ?? DEPTH_DEFAULTS.resample,
    mean: config.image_mean ?? DEPTH_DEFAULTS.mean,
    std: config.image_std ?? DEPTH_DEFAULTS.std,
  }
}

async function readPreprocessor(model: BuiltinModel): Promise<DepthPreprocessor> {
  const file = path.join(modelDir(model), 'preprocessor_config.json')

  try {
    const text = await fs.readFile(file, 'utf8')
    const parsed = DepthPreprocessorConfigSchema.safeParse(JSON.parse(text))

    if (!parsed.success) {
      logDepthDefaultsOnce()

      return DEPTH_DEFAULTS
    }

    return toPreprocessor(parsed.data)
  } catch {
    logDepthDefaultsOnce()

    return DEPTH_DEFAULTS
  }
}

export async function depthAvailability(): Promise<DepthAvailability> {
  if (isBlurMockMode()) {
    return { enabled: true, reason: null }
  }

  const choice = pickDepthModel(listBuiltinModels())

  if (isNil(choice)) {
    return { enabled: false, reason: 'The depth model is not available yet' }
  }

  if (!(await isModelInstalled(choice.model))) {
    return { enabled: false, reason: 'Depth Anything V2 Small is not installed' }
  }

  return { enabled: true, reason: null }
}

export async function resolveDepth(): Promise<ResolvedDepth> {
  const availability = await depthAvailability()

  if (!availability.enabled) {
    throw new HttpError(409, availability.reason ?? 'Blur background is unavailable')
  }

  const choice = pickDepthModel(listBuiltinModels())

  if (isNil(choice)) {
    throw new HttpError(409, 'The depth model is not available yet')
  }

  if (choice.isFallback) {
    logDepthFallbackOnce()
  }

  return {
    model: choice.model,
    modelPath: await findModelFilePath({ model: choice.model, suffix: '.onnx' }),
    preprocessor: await readPreprocessor(choice.model),
    isFallback: choice.isFallback,
  }
}
