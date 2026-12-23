import { isNil } from 'lodash-es'

import { PRICING_VERSION } from '../constants'
import { maskInputImageCount } from '../mask/input-images'
import { primaryBinding } from '../presets/common/bindings'
import { imageResolutionPixels } from '../presets/common/display'
import type { ImagePreset, ImageQuality } from '../presets/image/types'
import { renderPromptForApi } from '../prompt-tokens'
import {
  type ImageGenerationInput,
  type ImageRecord,
  isImageActiveStatus,
} from '../schemas/image-record'
import { hasExactLinePricing, isRateStampValid } from './rate-stamp'

type PriceMode = 'mask' | 'plain'

export interface ImagePriceSignature {
  modelId: string
  mode: PriceMode
  size: string | null
  aspectRatio: string
  quality: ImageQuality | null
  background: string | null
  count: number
  inputImages: number
  references: number
  promptChars: number
}

interface ImagePriceSignatureParams {
  preset: ImagePreset
  input: ImageGenerationInput
}

interface PriceCandidate {
  record: ImageRecord
  signature: ImagePriceSignature
}

interface PriceCandidateParams {
  preset: ImagePreset
  wanted: ImagePriceSignature
  record: ImageRecord
  currentStamp: string | null
  isExactLine: boolean
}

interface CandidatePick {
  candidate: PriceCandidate
  distance: number
}

interface ScaledPriceParams {
  candidate: PriceCandidate
  wanted: ImagePriceSignature
  megapixelRatio: number
}

interface ResolutionPixelsParams {
  preset: ImagePreset
  resolution: string | null
  aspect: string
}

function priceModeOf(input: ImageGenerationInput): PriceMode {
  if (isNil(input.maskPrimaryImageId)) {
    return 'plain'
  }

  return 'mask'
}

/**
 * Request dimensions that make two image runs comparable for a learned price.
 */
export function imagePriceSignature(params: ImagePriceSignatureParams): ImagePriceSignature {
  const { preset, input } = params

  return {
    modelId: preset.id,
    mode: priceModeOf(input),
    size: input.resolution,
    aspectRatio: input.aspectRatio,
    quality: input.quality ?? preset.defaultQuality ?? null,
    background: input.background ?? preset.defaultBackground ?? null,
    count: input.count,
    inputImages: maskInputImageCount({ preset, input }),
    references: input.references.length,
    promptChars: renderPromptForApi(input.prompt.trim(), preset).length,
  }
}

export function isSameImageRecipe(left: ImagePriceSignature, right: ImagePriceSignature): boolean {
  return (
    left.modelId === right.modelId &&
    left.mode === right.mode &&
    left.size === right.size &&
    left.aspectRatio === right.aspectRatio &&
    left.quality === right.quality &&
    left.background === right.background &&
    left.inputImages === right.inputImages &&
    left.references === right.references &&
    left.promptChars === right.promptChars
  )
}

function isSameImagePriceSignature(left: ImagePriceSignature, right: ImagePriceSignature): boolean {
  return isSameImageRecipe(left, right) && left.count === right.count
}

function hasActualPrice(record: ImageRecord): boolean {
  const actualUsd = record.cost.actualUsd

  if (isNil(actualUsd)) {
    return false
  }

  return Number.isFinite(actualUsd) && actualUsd > 0
}

function priceCandidateOf(params: PriceCandidateParams): PriceCandidate | null {
  const { preset, wanted, record, currentStamp, isExactLine } = params

  if (isImageActiveStatus(record.status)) {
    return null
  }

  if (record.preset.id !== preset.id) {
    return null
  }

  if (record.cost.pricingVersion !== PRICING_VERSION) {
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

  if (!hasActualPrice(record)) {
    return null
  }

  const signature = imagePriceSignature({ preset, input: record.input })

  if (signature.mode !== wanted.mode) {
    return null
  }

  return { record, signature }
}

function latestCandidate(candidates: readonly PriceCandidate[]): PriceCandidate | null {
  let latest: PriceCandidate | null = null

  for (const candidate of candidates) {
    if (isNil(latest) || candidate.record.createdAt > latest.record.createdAt) {
      latest = candidate
    }
  }

  return latest
}

function pickClosest(
  candidates: readonly PriceCandidate[],
  distanceOf: (candidate: PriceCandidate) => number,
): PriceCandidate | null {
  let picked: CandidatePick | null = null

  for (const candidate of candidates) {
    const distance = distanceOf(candidate)

    if (
      isNil(picked) ||
      distance < picked.distance ||
      (distance === picked.distance &&
        candidate.record.createdAt > picked.candidate.record.createdAt)
    ) {
      picked = { candidate, distance }
    }
  }

  if (isNil(picked)) {
    return null
  }

  return picked.candidate
}

function resolutionPixelsOf(params: ResolutionPixelsParams): number | null {
  const { preset, resolution, aspect } = params

  if (isNil(resolution)) {
    return null
  }

  return imageResolutionPixels({ preset, resolution, aspect })
}

function scaledPrice(params: ScaledPriceParams): number | null {
  const { candidate, wanted, megapixelRatio } = params
  const actualUsd = candidate.record.cost.actualUsd

  if (isNil(actualUsd)) {
    return null
  }

  const countRatio = wanted.count / Math.max(candidate.signature.count, 1)

  return actualUsd * countRatio * megapixelRatio
}

interface LastActualImagePriceParams {
  preset: ImagePreset
  input: ImageGenerationInput
  records: readonly ImageRecord[]
  rateStamp: string | null
}

/**
 * Last actual price of a finished image run with the same request signature,
 * or the nearest comparable run when no exact signature exists.
 */
export function lastActualImagePrice(params: LastActualImagePriceParams): number | null {
  const { preset, input, records, rateStamp } = params
  const isExactLine = hasExactLinePricing(primaryBinding(preset).pricing)
  const wanted = imagePriceSignature({ preset, input })
  const candidates: PriceCandidate[] = []

  for (const record of records) {
    const candidate = priceCandidateOf({
      preset,
      wanted,
      record,
      currentStamp: rateStamp,
      isExactLine,
    })

    if (!isNil(candidate)) {
      candidates.push(candidate)
    }
  }

  const exact = latestCandidate(
    candidates.filter((candidate) => {
      return isSameImagePriceSignature(wanted, candidate.signature)
    }),
  )

  if (!isNil(exact)) {
    return exact.record.cost.actualUsd
  }

  const sameSize = candidates.filter((candidate) => {
    return candidate.signature.size === wanted.size
  })

  const closestInput = pickClosest(sameSize, (candidate) => {
    return Math.abs(candidate.signature.inputImages - wanted.inputImages)
  })

  if (!isNil(closestInput)) {
    return scaledPrice({ candidate: closestInput, wanted, megapixelRatio: 1 })
  }

  const wantedPixels = resolutionPixelsOf({
    preset,
    resolution: wanted.size,
    aspect: input.aspectRatio,
  })

  const fallback = pickClosest(candidates, (candidate) => {
    const pixels = resolutionPixelsOf({
      preset,
      resolution: candidate.signature.size,
      aspect: candidate.record.input.aspectRatio,
    })

    if (isNil(wantedPixels) || isNil(pixels)) {
      return Number.POSITIVE_INFINITY
    }

    return Math.abs(wantedPixels - pixels)
  })

  if (isNil(fallback)) {
    return null
  }

  const fallbackPixels = resolutionPixelsOf({
    preset,
    resolution: fallback.signature.size,
    aspect: fallback.record.input.aspectRatio,
  })

  let megapixelRatio = 1

  if (!isNil(wantedPixels) && !isNil(fallbackPixels) && fallbackPixels > 0) {
    megapixelRatio = wantedPixels / fallbackPixels
  }

  return scaledPrice({ candidate: fallback, wanted, megapixelRatio })
}
