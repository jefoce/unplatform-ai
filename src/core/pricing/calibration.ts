import { isEqual, isNil } from 'lodash-es'

import type { MediaKindCounts } from '../media/media-types'
import type { ImagePreset } from '../presets/image/types'
import type { VideoPreset, VideoQuality } from '../presets/video/types'
import { referenceSlots } from '../prompt-tokens'
import { type GenerationInput, type GenerationRecord } from '../schemas/generation-record'
import {
  type ImageGenerationInput,
  type ImageRecord,
  isImageActiveStatus,
} from '../schemas/image-record'
import { isGenerationActiveStatus } from '../types'
import { imagePriceSignature, isSameImagePriceSignature } from './learned'

const MIN_NORMAL_RATIO = 0.9
const MAX_NORMAL_RATIO = 1.1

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

export function calibrationScaleOf(ratio: number | null): number {
  if (isNil(ratio) || !Number.isFinite(ratio)) {
    return 1
  }

  if (ratio >= MIN_NORMAL_RATIO && ratio <= MAX_NORMAL_RATIO) {
    return 1
  }

  return ratio
}

interface ImageCalibrationParams {
  preset: ImagePreset
  input: ImageGenerationInput
  records: readonly ImageRecord[]
}

export function lastImageCalibrationRatio(params: ImageCalibrationParams): number | null {
  const { preset, input, records } = params
  const wanted = imagePriceSignature({ preset, input })
  let latest: ImageRecord | null = null

  for (const record of records) {
    if (isImageActiveStatus(record.status) || record.preset.id !== preset.id) {
      continue
    }

    const signature = imagePriceSignature({ preset, input: record.input })

    if (!isSameImagePriceSignature(wanted, signature) || isNil(costRatioOf(record.cost))) {
      continue
    }

    if (isNil(latest) || record.createdAt > latest.createdAt) {
      latest = record
    }
  }

  if (isNil(latest)) {
    return null
  }

  return costRatioOf(latest.cost)
}

export interface VideoPriceSignature {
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

export interface VideoPriceSignatureParams {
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

export function videoPriceSignature(params: VideoPriceSignatureParams): VideoPriceSignature {
  const { preset, input, references, frameImages, referenceSeconds } = params

  return {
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
}

export function lastVideoCalibrationRatio(params: VideoCalibrationParams): number | null {
  const { preset, input, references, frameImages, referenceSeconds, records } = params
  const wanted = videoPriceSignature({ preset, input, references, frameImages, referenceSeconds })
  let latest: GenerationRecord | null = null

  for (const record of records) {
    if (isGenerationActiveStatus(record.status) || record.preset.id !== preset.id) {
      continue
    }

    const signature = videoPriceSignature({
      preset,
      input: record.input,
      references: recordReferenceCounts(record),
      frameImages: countFrameImages(record.input),
      referenceSeconds: record.cost.referenceSeconds ?? 0,
    })

    if (!isEqual(wanted, signature) || isNil(costRatioOf(record.cost))) {
      continue
    }

    if (isNil(latest) || record.createdAt > latest.createdAt) {
      latest = record
    }
  }

  if (isNil(latest)) {
    return null
  }

  return costRatioOf(latest.cost)
}
