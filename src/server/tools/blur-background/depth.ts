import 'server-only'

import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'
import { z } from 'zod'

import { DEPTH_MAP_HIGH_INPUT_SCALE } from '@/core/constants'
import type { DepthMode } from '@/core/models/model-constants'
import type { BuiltinModel, DepthInput } from '@/core/models/model-schema'
import { DEPTH_MODEL_ID, type DepthMapDetail } from '@/core/tools/depth-map'
import { ModelMissingError } from '@/core/tools/tool-errors'

import { HttpError } from '../../errors'
import { listBuiltinModels } from '../../models/manifest'
import { findModelFilePath, isModelInstalled, modelDir } from '../../models/store'
import { isBlurMockMode, mockDepthExecutor } from './mock'
import { type BlurDepthConfig, createDepthExecutor, type DepthExecutor } from './session'

export const PREFERRED_DEPTH_MODEL_ID = DEPTH_MODEL_ID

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

/**
 * Depth pack, its ONNX path and the preprocessor it needs.
 * @internal
 */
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

/**
 * Resolves the installed depth pack for the blur and depth tools.
 * @internal
 */
export async function resolveDepth(): Promise<ResolvedDepth> {
  const model = pickDepthModel(listBuiltinModels())

  if (isNil(model)) {
    throw new HttpError(409, NOT_AVAILABLE)
  }

  if (!(await isModelInstalled(model))) {
    throw new ModelMissingError([model.id])
  }

  return {
    model,
    modelPath: await findModelFilePath({ model, suffix: '.onnx' }),
    preprocessor: await readPreprocessor(model),
  }
}

export interface DepthSetup {
  executor: DepthExecutor
  modelId: string
  depthMode: DepthMode
  config: BlurDepthConfig | null
}

interface DetailSideParams {
  base: number
  multipleOf: number
  detail: DepthMapDetail
}

function detailSide(params: DetailSideParams): number {
  const { base, multipleOf, detail } = params

  if (detail === 'standard') {
    return base
  }

  const scaled = base * DEPTH_MAP_HIGH_INPUT_SCALE

  if (multipleOf <= 0) {
    return scaled
  }

  return Math.max(base, Math.round(scaled / multipleOf) * multipleOf)
}

export interface CreateDepthSetupParams {
  detail?: DepthMapDetail
}

/**
 * Depth executor and config, at the standard or High Detail input side.
 */
export async function createDepthSetup(params?: CreateDepthSetupParams): Promise<DepthSetup> {
  if (isBlurMockMode()) {
    return {
      executor: mockDepthExecutor,
      modelId: 'mock',
      depthMode: 'inverse',
      config: null,
    }
  }

  const depth = await resolveDepth()
  const detail = params?.detail ?? 'standard'

  const config: BlurDepthConfig = {
    modelPath: depth.modelPath,
    size: detailSide({
      base: depth.preprocessor.size,
      multipleOf: depth.preprocessor.multipleOf,
      detail,
    }),
    multipleOf: depth.preprocessor.multipleOf,
    resample: depth.preprocessor.resample,
    mean: depth.preprocessor.mean,
    std: depth.preprocessor.std,
  }

  return {
    executor: createDepthExecutor(config),
    modelId: depth.model.id,
    depthMode: depth.model.depthMode ?? 'inverse',
    config,
  }
}
