import { randomUUID } from 'node:crypto'

import { isNil } from 'lodash-es'

import { PRICING_VERSION } from '@/core/constants'
import { primaryBinding } from '@/core/presets/common/bindings'
import type { ImagePreset } from '@/core/presets/image/types'
import type { VideoPreset } from '@/core/presets/video/types'
import type { PriceLine } from '@/core/pricing/line-types'
import { parseImagePricingSkus, parseVideoPricingSkus } from '@/core/pricing/lines'
import type { GenerationInput, GenerationRecord } from '@/core/schemas/generation-record'
import type { ImageGenerationInput, ImageRecord } from '@/core/schemas/image-record'
import { loadLivePricing } from '@/server/pricing/live'
import { deleteGenerationFiles, listGenerations } from '@/server/repos/generations'
import { deleteImageFiles, listImages } from '@/server/repos/images'

import { imagePreset } from './image-presets'
import { imageRecord } from './image-record'
import { testRateStampOf } from './rate-stamp'
import { required } from './required'
import { storedRecord } from './stored-record'

export async function clearPricingRecords(): Promise<void> {
  for (const record of await listImages()) {
    await deleteImageFiles(record.id)
  }

  for (const record of await listGenerations()) {
    await deleteGenerationFiles(record.id)
  }
}

export function fluxMaskInput(overrides: Partial<ImageGenerationInput> = {}): ImageGenerationInput {
  return {
    presetId: 'flux-3-1-image',
    prompt: 'a cat',
    count: 1,
    aspectRatio: '1:1',
    resolution: '1K',
    quality: 'high',
    background: null,
    references: [],
    seed: null,
    maskPrimaryImageId: '00000000-0000-4000-8000-000000000101',
    maskRefIds: [],
    ...overrides,
  }
}

export function tokenImageInput(
  overrides: Partial<ImageGenerationInput> = {},
): ImageGenerationInput {
  return {
    presetId: 'gemini-2.5-flash-image',
    prompt: 'a cat',
    count: 1,
    aspectRatio: '1:1',
    resolution: null,
    quality: null,
    background: null,
    references: [],
    seed: null,
    ...overrides,
  }
}

export function fluxMaskRecord(params: {
  actualUsd: number
  rateStamp?: string
  input?: Partial<ImageGenerationInput>
}): ImageRecord {
  const preset = imagePreset('flux-3-1-image')

  return imageRecord({
    id: randomUUID(),
    createdAt: '2026-12-20T00:00:00.000Z',
    updatedAt: '2026-12-20T00:00:00.000Z',
    status: 'completed',
    preset: {
      id: preset.id,
      title: preset.title,
      slug: primaryBinding(preset).modelId,
    },
    input: fluxMaskInput(params.input),
    cost: {
      currency: 'USD',
      unit: 'image',
      estimatedUsd: 0.01,
      actualUsd: params.actualUsd,
      priceSource: 'fallback',
      billed: true,
      pricingVersion: PRICING_VERSION,
      ...(isNil(params.rateStamp) ? {} : { rateStamp: params.rateStamp }),
    },
  })
}

export function imageTokenRecord(params: {
  preset: ImagePreset
  input: ImageGenerationInput
  actualUsd: number
  rateStamp?: string
}): ImageRecord {
  const { preset, input, actualUsd, rateStamp } = params

  return imageRecord({
    id: randomUUID(),
    createdAt: '2026-12-20T00:00:00.000Z',
    updatedAt: '2026-12-20T00:00:00.000Z',
    status: 'completed',
    preset: {
      id: preset.id,
      title: preset.title,
      slug: primaryBinding(preset).modelId,
    },
    input,
    cost: {
      currency: 'USD',
      unit: 'token',
      estimatedUsd: 0.01,
      actualUsd,
      priceSource: 'live',
      billed: true,
      pricingVersion: PRICING_VERSION,
      ...(isNil(rateStamp) ? {} : { rateStamp }),
    },
  })
}

async function liveLinesOf(
  preset: ImagePreset | VideoPreset,
  kind: 'image' | 'video',
): Promise<readonly PriceLine[]> {
  const binding = primaryBinding(preset)

  const live = await loadLivePricing({
    provider: binding.provider,
    kind,
    modelId: binding.modelId,
    fallback: binding.pricing.fallback,
    presetId: preset.id,
  })

  if (!isNil(live.lines)) {
    return live.lines
  }

  if (kind === 'image') {
    return parseImagePricingSkus(live.skus).lines
  }

  return parseVideoPricingSkus(live.skus).lines
}

export async function liveStampOf(
  preset: ImagePreset | VideoPreset,
  kind: 'image' | 'video',
): Promise<string> {
  const lines = await liveLinesOf(preset, kind)

  return required(testRateStampOf(lines), `${preset.id} live rate stamp`)
}

export function videoRecord(params: {
  preset: VideoPreset
  input: GenerationInput
  actualUsd: number
  rateStamp?: string
}): GenerationRecord {
  const { preset, input, actualUsd, rateStamp } = params
  const base = storedRecord(randomUUID())

  return {
    ...base,
    createdAt: '2026-12-20T00:00:00.000Z',
    updatedAt: '2026-12-20T00:00:00.000Z',
    status: 'completed',
    preset: {
      id: preset.id,
      title: preset.title,
      slug: primaryBinding(preset).modelId,
    },
    input,
    inputsSnapshot: {},
    cost: {
      currency: 'USD',
      pricePerSec: actualUsd / Math.max(input.duration, 1),
      priceSource: 'live',
      estimatedUsd: actualUsd / 3,
      actualUsd,
      referenceSeconds: 0,
      pricingVersion: PRICING_VERSION,
      isByok: false,
      billed: true,
      ...(isNil(rateStamp) ? {} : { rateStamp }),
    },
  }
}
