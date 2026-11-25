import 'server-only'

import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'
import { z } from 'zod'

import type { BuiltinModel, DepthInput } from '@/core/models/model-schema'

import { HttpError } from '../../errors'
import { listBuiltinModels } from '../../models/manifest'
import { findModelFilePath, isModelInstalled, modelDir } from '../../models/store'
import { isBlurMockMode } from './mock'

export const PREFERRED_DEPTH_MODEL_ID = 'depth-anything-3-small'

const NOT_AVAILABLE = 'The depth model is not available yet'
const NOT_INSTALLED = 'Depth Anything V3 Small is not installed'

/**
 * Preprocessing for the DA3 row when the pack has no config file.
 * V2-era values, unverified: the V3 ONNX dims are dynamic and the export ships no config.
 * Source: onnx-community/depth-anything-v2-small preprocessor_config.json.
 */
const DA3_DEPTH_INPUT: DepthInput = {
  size: 518,
  divisor: 14,
  mean: [0.485, 0.456, 0.406],
  std: [0.229, 0.224, 0.225],
  resample: 3,
}

let hasWarnedUnverifiedInput = false

function warnUnverifiedInput(input: DepthInput): void {
  if (hasWarnedUnverifiedInput) {
    return
  }

  hasWarnedUnverifiedInput = true

  console.warn(
    `[unplatform-ai] depth input ${input.size}/${input.divisor} is unverified, using the DA3 defaults`,
  )
}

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

function toPreprocessor(
  config: z.infer<typeof DepthPreprocessorConfigSchema> | null,
  fallback: DepthInput,
): DepthPreprocessor {
  const source = config ?? {}
  const longestEdge = source.size?.longest_edge
  const multipleOf = source.multiple_of ?? source.ensure_multiple_of

  return {
    size: longestEdge ?? fallback.size,
    multipleOf: multipleOf ?? fallback.divisor,
    resample: source.resample ?? fallback.resample,
    mean: source.image_mean ?? fallback.mean,
    std: source.image_std ?? fallback.std,
  }
}

/**
 * Reads the pack config, falling back to the row defaults.
 * A missing or malformed config never disables the tool.
 */
export async function readPreprocessor(model: BuiltinModel): Promise<DepthPreprocessor> {
  const fallback = model.depthInput ?? DA3_DEPTH_INPUT

  if (isNil(model.depthInput)) {
    warnUnverifiedInput(fallback)
  }

  const file = path.join(modelDir(model), 'preprocessor_config.json')

  try {
    const text = await fs.readFile(file, 'utf8')
    const parsed = DepthPreprocessorConfigSchema.safeParse(JSON.parse(text))
    const config = parsed.success ? parsed.data : null

    return toPreprocessor(config, fallback)
  } catch {
    return toPreprocessor(null, fallback)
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
