import { isEqual, isNil } from 'lodash-es'

import { PRICING_VERSION } from '../constants'
import type { MediaKindCounts } from '../media/media-types'
import { primaryBinding } from '../presets/common/bindings'
import type { ImagePreset } from '../presets/image/types'
import type { VideoPreset, VideoQuality } from '../presets/video/types'
import { referenceSlots } from '../prompt-tokens'
import { type GenerationInput, type GenerationRecord } from '../schemas/generation-record'
import {
  type ImageGenerationInput,
  type ImageRecord,
  isImageActiveStatus,
} from '../schemas/image-record'
import { type ImagePriceSignature, imagePriceSignature, isSameImageRecipe } from './learned'
import { hasExactLinePricing, isRateStampValid } from './rate-stamp'
import { isVideoCalibrationCandidate } from './video-calibration'

const LEARNED_RELATIVE_THRESHOLD = 0.1
const RELATIVE_EPSILON = 1e-9

export interface CostLike {
  estimatedUsd: number | null
  actualUsd: number | null
}

export function costRatioOf(cost: CostLike): number | null {
  const { actualUsd, estimatedUsd } = cost

  if (isNil(actualUsd) || isNil(estimatedUsd)) {
    return null
  }

  if (!Number.isFinite(actualUsd) || !Number.isFinite(estimatedUsd)) {
    return null
  }

  if (actualUsd <= 0 || estimatedUsd <= 0) {
    return null
  }

  return actualUsd / estimatedUsd
}

function actualUsdOf(cost: CostLike): number | null {
  const { actualUsd } = cost

  if (isNil(actualUsd) || !Number.isFinite(actualUsd) || actualUsd <= 0) {
    return null
  }

  return actualUsd
}

/**
 * Learned total to show when the formula is more than ten percent away.
 */
export function learnedQuoteUsd(formulaUsd: number, learnedUsd: number | null): number | null {
  if (isNil(learnedUsd) || !shouldUseLearnedPrice(formulaUsd, learnedUsd)) {
    return null
  }

  return learnedUsd
}

/**
 * True when the formula quote is more than ten percent from the actual charge.
 * Exactly ten percent keeps the formula quote.
 */
export function shouldUseLearnedPrice(formulaUsd: number, learnedUsd: number | null): boolean {
  if (isNil(learnedUsd) || !Number.isFinite(learnedUsd) || learnedUsd <= 0) {
    return false
  }

  if (!Number.isFinite(formulaUsd)) {
    return false
  }

  const difference = Math.abs(formulaUsd - learnedUsd)

  return difference > learnedUsd * LEARNED_RELATIVE_THRESHOLD + learnedUsd * RELATIVE_EPSILON
}

interface ImageCalibrationParams {
  preset: ImagePreset
  input: ImageGenerationInput
  records: readonly ImageRecord[]
  rateStamp: string | null
}

interface ImageCalibrationCandidate {
  actualUsd: number
  count: number
  createdAt: string
}

interface ImageCalibrationCandidateParams {
  preset: ImagePreset
  wanted: ImagePriceSignature
  record: ImageRecord
  currentStamp: string | null
  isExactLine: boolean
}

function imageCalibrationCandidate(
  params: ImageCalibrationCandidateParams,
): ImageCalibrationCandidate | null {
  const { preset, wanted, record, currentStamp, isExactLine } = params

  if (
    isImageActiveStatus(record.status) ||
    record.preset.id !== preset.id ||
    record.cost.pricingVersion !== PRICING_VERSION
  ) {
    return null
  }

  if (
    !isRateStampValid({
      storedStamp: record.cost.rateStamp,
      currentStamp,
      isExactLine,
    })
  ) {
    return null
  }

  const actualUsd = actualUsdOf(record.cost)

  if (isNil(actualUsd)) {
    return null
  }

  const signature = imagePriceSignature({ preset, input: record.input })

  if (!isSameImageRecipe(wanted, signature) || signature.count <= 0) {
    return null
  }

  return { actualUsd, count: signature.count, createdAt: record.createdAt }
}

export function lastImageCalibrationActual(params: ImageCalibrationParams): number | null {
  const { preset, input, records, rateStamp } = params
  const isExactLine = hasExactLinePricing(primaryBinding(preset).pricing)
  const wanted = imagePriceSignature({ preset, input })
  let latest: ImageCalibrationCandidate | null = null

  for (const record of records) {
    const candidate = imageCalibrationCandidate({
      preset,
      wanted,
      record,
      currentStamp: rateStamp,
      isExactLine,
    })

    if (isNil(candidate)) {
      continue
    }

    if (isNil(latest) || candidate.createdAt > latest.createdAt) {
      latest = candidate
    }
  }

  if (isNil(latest)) {
    return null
  }

  return (latest.actualUsd * wanted.count) / latest.count
}

interface VideoPriceSignature {
  isEdit: boolean
  presetId: string
  resolution: string
  aspectRatio: string
  quality: VideoQuality | null
  audio: boolean
  duration: number
  referenceImages: number
  frameImages: number
  referenceSeconds: number
  hasVideoInput: boolean
  promptChars: number
}

interface VideoPriceSignatureParams {
  preset: VideoPreset
  input: GenerationInput
  references: MediaKindCounts
  frameImages: number
  referenceSeconds: number
}

function effectiveVideoAudio(preset: VideoPreset, input: GenerationInput): boolean {
  if (!preset.audio.supported) {
    return false
  }

  if (preset.audio.canDisable) {
    return input.audio !== false
  }

  return true
}

function videoPriceSignature(params: VideoPriceSignatureParams): VideoPriceSignature {
  const { preset, input, references, frameImages, referenceSeconds } = params

  return {
    isEdit: input.tab === 'edit',
    presetId: preset.id,
    resolution: input.resolution,
    aspectRatio: input.aspectRatio,
    quality: input.quality ?? preset.defaultQuality ?? null,
    audio: effectiveVideoAudio(preset, input),
    duration: input.duration,
    referenceImages: references.image,
    frameImages,
    referenceSeconds,
    hasVideoInput: references.video > 0 || referenceSeconds > 0,
    promptChars: input.prompt.length,
  }
}

function countFrameImages(input: GenerationInput): number {
  if (input.tab !== 'frames') {
    return 0
  }

  let count = 0

  if (!isNil(input.frames.start)) {
    count += 1
  }

  if (!isNil(input.frames.end)) {
    count += 1
  }

  return count
}

function recordReferenceCounts(record: GenerationRecord): MediaKindCounts {
  if (record.input.tab !== 'references') {
    return { image: 0, video: 0, audio: 0 }
  }

  return referenceSlots(record.input.references, (id) => {
    return record.inputsSnapshot[id]?.kind
  }).counts
}

interface VideoCalibrationParams extends VideoPriceSignatureParams {
  records: readonly GenerationRecord[]
  rateStamp: string | null
}

export function lastVideoCalibrationActual(params: VideoCalibrationParams): number | null {
  const { preset, input, references, frameImages, referenceSeconds, records, rateStamp } = params
  const isExactLine = hasExactLinePricing(primaryBinding(preset).pricing)
  const wanted = videoPriceSignature({ preset, input, references, frameImages, referenceSeconds })
  let latest: number | null = null
  let latestAt = ''

  for (const record of records) {
    if (!isVideoCalibrationCandidate({ preset, record, rateStamp, isExactLine })) {
      continue
    }

    const actualUsd = actualUsdOf(record.cost)

    if (isNil(actualUsd)) {
      continue
    }

    const signature = videoPriceSignature({
      preset,
      input: record.input,
      references: recordReferenceCounts(record),
      frameImages: countFrameImages(record.input),
      referenceSeconds: record.cost.referenceSeconds ?? 0,
    })

    if (!isEqual(wanted, signature)) {
      continue
    }

    if (isNil(latest) || record.createdAt > latestAt) {
      latest = actualUsd
      latestAt = record.createdAt
    }
  }

  return latest
}
