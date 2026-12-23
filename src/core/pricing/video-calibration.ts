import { PRICING_VERSION } from '../constants'
import type { VideoPreset } from '../presets/video/types'
import type { GenerationRecord } from '../schemas/generation-record'
import { isGenerationActiveStatus } from '../types'
import { isRateStampValid } from './rate-stamp'

interface VideoCalibrationCandidateParams {
  preset: VideoPreset
  record: GenerationRecord
  rateStamp: string | null
  isExactLine: boolean
}

export function isVideoCalibrationCandidate(params: VideoCalibrationCandidateParams): boolean {
  const { preset, record, rateStamp, isExactLine } = params

  if (
    isGenerationActiveStatus(record.status) ||
    record.preset.id !== preset.id ||
    record.cost.pricingVersion !== PRICING_VERSION
  ) {
    return false
  }

  return isRateStampValid({
    storedStamp: record.cost.rateStamp,
    currentStamp: rateStamp,
    isExactLine,
  })
}
