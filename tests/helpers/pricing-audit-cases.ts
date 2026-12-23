import { PRICING_VERSION } from '@/core/constants'
import { primaryBinding } from '@/core/presets/common/bindings'
import type { ImagePreset } from '@/core/presets/image/types'
import type { VideoPreset } from '@/core/presets/video/types'
import type { ImageGenerationInput, ImageRecord } from '@/core/schemas/image-record'

import { imageRecord } from './image-record'
import {
  IMAGE_AUDIT_ROWS,
  type ImageAuditRow,
  imageGenerationInput,
  type VideoDraftParams,
} from './pricing-audit'

export interface VideoAuditCase {
  name: string
  draft: Omit<VideoDraftParams, 'preset'>
  usd: number
  listUsd: number
}

export const FLUX_VIDEO_ROWS: readonly VideoAuditCase[] = [
  {
    name: '720p 5s high with 1 image ref at 50% off',
    draft: {
      resolution: '720p',
      duration: 5,
      quality: 'high',
      references: ['ref-1'],
    },
    usd: 0.325,
    listUsd: 0.65,
  },
  {
    name: '720p 5s high without a ref at 50% off',
    draft: { resolution: '720p', duration: 5, quality: 'high' },
    usd: 0.3,
    listUsd: 0.6,
  },
  {
    name: '720p 5s low without a ref at 50% off',
    draft: { resolution: '720p', duration: 5, quality: 'low' },
    usd: 0.25,
    listUsd: 0.5,
  },
]

export const MINIMAX_MAX_ROWS: readonly VideoAuditCase[] = [
  {
    name: '480p 5s',
    draft: { resolution: '480p', duration: 5, quality: null },
    usd: 0.25,
    listUsd: 0.25,
  },
  {
    name: '768p 5s',
    draft: { resolution: '768p', duration: 5, quality: null },
    usd: 0.4,
    listUsd: 0.4,
  },
]

export const MUSE_VIDEO_ROWS: readonly VideoAuditCase[] = [
  {
    name: '720p 5s',
    draft: { resolution: '720p', duration: 5, quality: null },
    usd: 0.4,
    listUsd: 0.4,
  },
]

export const SEEDANCE_26_ROWS: readonly VideoAuditCase[] = [
  {
    name: '720p 5s',
    draft: { resolution: '720p', duration: 5, quality: null },
    usd: 1.2636,
    listUsd: 1.2636,
  },
  {
    name: '1080p 5s',
    draft: { resolution: '1080p', duration: 5, quality: null },
    usd: 3.1104,
    listUsd: 3.1104,
  },
  {
    name: '4K 5s',
    draft: { resolution: '4K', duration: 5, quality: null },
    usd: 5.0544,
    listUsd: 5.0544,
  },
]

export interface FluxImageRow {
  name: string
  resolution: string
  quality: 'high' | 'low'
  usd: number
}

export const FLUX_IMAGE_ROWS: readonly FluxImageRow[] = [
  { name: '2K high', resolution: '2K', quality: 'high', usd: 0.045 },
  { name: '1K high', resolution: '1K', quality: 'high', usd: 0.0225 },
  { name: '1K low', resolution: '1K', quality: 'low', usd: 0.01125 },
]

export const ANCHOR_ROWS: readonly ImageAuditRow[] = IMAGE_AUDIT_ROWS.filter((row) => {
  return row.isAnchor
})

export function withVideoModel(preset: VideoPreset, id: string, modelId: string): VideoPreset {
  return {
    ...preset,
    id,
    bindings: [{ ...primaryBinding(preset), modelId }],
  }
}

export function withImageModel(preset: ImagePreset, id: string, modelId: string): ImagePreset {
  return {
    ...preset,
    id,
    bindings: [{ ...preset.bindings[0], modelId }],
  }
}

export function fluxImageInput(resolution: string, quality: 'high' | 'low') {
  return imageGenerationInput({
    presetId: 'flux-3-1-image',
    resolution,
    quality,
  })
}

export function learnedFluxRecord(preset: ImagePreset, input: ImageGenerationInput): ImageRecord {
  return imageRecord({
    id: '00000000-0000-4000-8000-000000000301',
    createdAt: '2026-12-18T04:10:00.000Z',
    updatedAt: '2026-12-18T04:10:00.000Z',
    status: 'completed',
    preset: {
      id: preset.id,
      title: preset.title,
      slug: primaryBinding(preset).modelId,
    },
    input,
    cost: {
      currency: 'USD',
      unit: 'image',
      estimatedUsd: 0.0225,
      actualUsd: 0.03375,
      priceSource: 'live',
      billed: true,
      pricingVersion: PRICING_VERSION,
    },
  })
}
