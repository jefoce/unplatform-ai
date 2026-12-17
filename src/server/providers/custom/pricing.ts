import 'server-only'

import { isNil } from 'lodash-es'

import { primaryBinding } from '@/core/presets/common/bindings'
import type { ImagePreset } from '@/core/presets/image/types'
import type { VideoPreset } from '@/core/presets/video/types'
import type { CustomEndpoint, CustomEndpointPricing } from '@/core/schemas/custom-endpoint'

export interface CustomRunPriceParams {
  endpoint: CustomEndpoint
  preset: VideoPreset | ImagePreset
  duration: number
}

export interface CustomRunPriceFromUsdParams {
  pricing: CustomEndpointPricing | null
  modelUsd: number | null
  seconds: number
}

/**
 * Endpoint override on one model run price.
 * Null or `model` mode keeps `modelUsd`, which may itself be null.
 */
export function customRunPriceFromUsd(params: CustomRunPriceFromUsdParams): number | null {
  const { pricing, modelUsd, seconds } = params

  if (isNil(pricing) || pricing.mode === 'model') {
    return modelUsd
  }

  if (pricing.mode === 'free') {
    return 0
  }

  if (pricing.mode === 'perSecond') {
    return pricing.usd * Math.max(seconds, 1)
  }

  return pricing.usd
}

/**
 * Endpoint override, else the model run price.
 * Null when neither source has a per-run price.
 */
export function resolveCustomRunPrice(params: CustomRunPriceParams): number | null {
  const { endpoint, preset, duration } = params

  return customRunPriceFromUsd({
    pricing: endpoint.pricing,
    modelUsd: modelRunPrice(preset),
    seconds: duration,
  })
}

/**
 * Run price from the preset fallback table, first finite value wins.
 * ponytail: w-pricing owns the perRun table keys.
 * Null when the preset has no per-run price.
 */
function modelRunPrice(preset: VideoPreset | ImagePreset): number | null {
  const pricing = primaryBinding(preset).pricing

  if (pricing.formula !== 'perRun') {
    return null
  }

  const value = Object.values(pricing.fallback).find((rate) => {
    return Number.isFinite(rate)
  })

  if (isNil(value)) {
    return null
  }

  return value
}
