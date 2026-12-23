import 'server-only'

import { isEmpty, isNil } from 'lodash-es'

import {
  DEFAULT_MATTING_FIT,
  DEFAULT_MATTING_KERNEL,
  DEFAULT_MATTING_NORMALIZATION,
  type MattingFit,
  type MattingKernel,
  type MattingNormalization,
} from '@/core/models/model-constants'
import type { BuiltinModel } from '@/core/models/model-schema'
import { ModelMissingError } from '@/core/tools/tool-errors'

import sharp, { SHARP_INPUT_OPTIONS, sharpQueue } from '../../media/sharp'
import { listBuiltinModels } from '../../models/manifest'
import { findModelFilePath, isModelInstalled } from '../../models/store'
import { removeBackgroundImage } from '../matting/engine'
import { createMattingSessionExecutor } from '../matting/session'
import type { MattingExecutor } from '../matting/types'
import type { DepthMap } from './engine'
import { isBlurMockMode } from './mock'

/**
 * Fast tier offered beside the depth model when nothing stronger is installed.
 */
const FAST_SUBJECT_MODEL_ID = 'u2net'

const SUBJECT_TIERS = ['quality', 'balanced', 'fast'] as const

const NOT_AVAILABLE = 'The remove background model is not available yet'
const NOT_INSTALLED = 'Remove background is not installed'

export interface SubjectAvailability {
  enabled: boolean
  reason: string | null
}

export interface ResolvedSubject {
  model: BuiltinModel
  modelPath: string
  normalization: MattingNormalization
  fit: MattingFit
  kernel: MattingKernel
}

/**
 * Matting packs in preference order: Quality, then Balanced, then Fast.
 */
function subjectCandidates(models: readonly BuiltinModel[]): BuiltinModel[] {
  const out: BuiltinModel[] = []

  for (const tier of SUBJECT_TIERS) {
    const model = models.find((entry) => {
      return entry.role === 'matting' && entry.tier === tier
    })

    if (!isNil(model)) {
      out.push(model)
    }
  }

  return out
}

/**
 * Best listed subject pack. Null when the manifest has no matting row.
 */
export function pickSubjectModel(models: readonly BuiltinModel[]): BuiltinModel | null {
  return subjectCandidates(models)[0] ?? null
}

export async function subjectAvailability(): Promise<SubjectAvailability> {
  if (isBlurMockMode()) {
    return { enabled: true, reason: null }
  }

  const candidates = subjectCandidates(listBuiltinModels())

  if (isEmpty(candidates)) {
    return { enabled: false, reason: NOT_AVAILABLE }
  }

  for (const model of candidates) {
    if (await isModelInstalled(model)) {
      return { enabled: true, reason: null }
    }
  }

  return { enabled: false, reason: NOT_INSTALLED }
}

/**
 * First installed subject pack, best tier first. Missing packs carry the Fast
 * id so the dialog can offer it.
 */
export async function resolveSubject(): Promise<ResolvedSubject> {
  const candidates = subjectCandidates(listBuiltinModels())

  for (const model of candidates) {
    if (await isModelInstalled(model)) {
      return {
        model,
        modelPath: await findModelFilePath({ model, suffix: '.onnx' }),
        normalization: model.mattingNormalization ?? DEFAULT_MATTING_NORMALIZATION,
        fit: model.mattingFit ?? DEFAULT_MATTING_FIT,
        kernel: model.mattingKernel ?? DEFAULT_MATTING_KERNEL,
      }
    }
  }

  throw new ModelMissingError([FAST_SUBJECT_MODEL_ID])
}

export function createSubjectExecutor(resolved: ResolvedSubject): MattingExecutor {
  const { modelPath, normalization, fit, kernel } = resolved

  return createMattingSessionExecutor({ modelPath, normalization, fit, kernel })
}

export interface SubjectReader {
  executor: MattingExecutor
}

export interface LoadSubjectParams {
  source: string
  reader: SubjectReader
  signal?: AbortSignal
}

/**
 * Best installed subject pack, or null when none is ready. The run then
 * blurs by depth alone.
 */
export async function createSubjectReader(): Promise<SubjectReader | null> {
  if (isBlurMockMode()) {
    return null
  }

  const availability = await subjectAvailability()

  if (!availability.enabled) {
    return null
  }

  return { executor: createSubjectExecutor(await resolveSubject()) }
}

/**
 * Subject mask at the source size, the portrait that stays sharp.
 */
export async function loadSubjectMask(params: LoadSubjectParams): Promise<DepthMap> {
  const { source, reader, signal } = params

  const result = await removeBackgroundImage({
    source,
    edge: 'soft',
    executor: reader.executor,
    signal,
  })

  const { data, info } = await sharpQueue.run(() => {
    return sharp(result.mask, SHARP_INPUT_OPTIONS)
      .greyscale()
      .raw()
      .toBuffer({ resolveWithObject: true })
  })

  return {
    data: Float32Array.from(data, (value) => {
      return value / 255
    }),
    width: info.width,
    height: info.height,
  }
}
