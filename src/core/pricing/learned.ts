import { isNil } from 'lodash-es'

import { maskInputImageCount } from '../mask/input-images'
import type { ImagePreset } from '../presets/image/types'
import {
  type ImageGenerationInput,
  type ImageRecord,
  isImageActiveStatus,
} from '../schemas/image-record'

type PriceMode = 'mask' | 'plain'

interface ImagePriceSignature {
  modelId: string
  mode: PriceMode
  size: string | null
  count: number
  inputImages: number
}

interface ImagePriceSignatureParams {
  preset: ImagePreset
  input: ImageGenerationInput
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
function imagePriceSignature(params: ImagePriceSignatureParams): ImagePriceSignature {
  const { preset, input } = params

  return {
    modelId: preset.id,
    mode: priceModeOf(input),
    size: input.resolution,
    count: input.count,
    inputImages: maskInputImageCount({ preset, input }),
  }
}

function isSameSignature(left: ImagePriceSignature, right: ImagePriceSignature): boolean {
  return (
    left.modelId === right.modelId &&
    left.mode === right.mode &&
    left.size === right.size &&
    left.count === right.count &&
    left.inputImages === right.inputImages
  )
}

function hasActualPrice(record: ImageRecord): boolean {
  const actualUsd = record.cost.actualUsd

  if (isNil(actualUsd)) {
    return false
  }

  return Number.isFinite(actualUsd) && actualUsd > 0
}

interface MatchingPriceRecordParams {
  preset: ImagePreset
  wanted: ImagePriceSignature
  record: ImageRecord
}

function isMatchingPriceRecord(params: MatchingPriceRecordParams): boolean {
  const { preset, wanted, record } = params

  if (isImageActiveStatus(record.status)) {
    return false
  }

  if (record.preset.id !== preset.id) {
    return false
  }

  if (!hasActualPrice(record)) {
    return false
  }

  const signature = imagePriceSignature({ preset, input: record.input })

  return isSameSignature(wanted, signature)
}

function isLaterRecord(record: ImageRecord, latest: ImageRecord | null): boolean {
  if (isNil(latest)) {
    return true
  }

  return record.createdAt > latest.createdAt
}

interface LastActualImagePriceParams {
  preset: ImagePreset
  input: ImageGenerationInput
  records: readonly ImageRecord[]
}

/**
 * Last actual price of a finished image run with the same request signature.
 */
export function lastActualImagePrice(params: LastActualImagePriceParams): number | null {
  const { preset, input, records } = params
  const wanted = imagePriceSignature({ preset, input })
  let latest: ImageRecord | null = null

  for (const record of records) {
    if (!isMatchingPriceRecord({ preset, wanted, record })) {
      continue
    }

    if (isLaterRecord(record, latest)) {
      latest = record
    }
  }

  if (isNil(latest)) {
    return null
  }

  return latest.cost.actualUsd
}
