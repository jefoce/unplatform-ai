import { isNil } from 'lodash-es'

import type { PriceLine } from './line-types'
import { normalizedVideoResolution, usdRate } from './lines-video-helpers'

const VIDEO_OUTPUT_SECONDS_PATTERN = /^video_output_seconds_(.+)$/u
const VIDEO_INPUT_SECONDS_PATTERN = /^video_input_seconds(?:_(.+))?$/u

export function videoOutputSecondsLine(key: string, value: unknown): PriceLine | null {
  const match = VIDEO_OUTPUT_SECONDS_PATTERN.exec(key)

  if (isNil(match)) {
    return null
  }

  const rate = usdRate(value)
  const rawResolution = match[1]

  if (isNil(rate) || isNil(rawResolution)) {
    return null
  }

  const resolution = normalizedVideoResolution(rawResolution)

  if (isNil(resolution)) {
    return null
  }

  return {
    billable: 'output',
    unit: 'second',
    rateUsd: rate,
    dims: { resolution },
    sourceKey: key,
  }
}

/**
 * Rates without a resolution, in cents: one output second, or the least a run costs.
 */
export function flatCentsLine(key: string, value: unknown): PriceLine | null {
  const rate = usdRate(value)

  if (isNil(rate)) {
    return null
  }

  const base = { rateUsd: rate / 100, dims: {}, sourceKey: key }

  if (key === 'cents_per_second_output') {
    return { ...base, billable: 'output', unit: 'second' }
  }

  if (key === 'minimum_cents_per_generation') {
    return { ...base, billable: 'run_minimum', unit: 'run' }
  }

  return null
}

export function videoInputSecondsLine(key: string, value: unknown): PriceLine | null {
  const match = VIDEO_INPUT_SECONDS_PATTERN.exec(key)

  if (isNil(match)) {
    return null
  }

  const rate = usdRate(value)

  if (isNil(rate)) {
    return null
  }

  const rawResolution = match[1]

  if (isNil(rawResolution)) {
    return {
      billable: 'input_video',
      unit: 'second',
      rateUsd: rate,
      dims: {},
      sourceKey: key,
    }
  }

  const resolution = normalizedVideoResolution(rawResolution)

  if (isNil(resolution)) {
    return null
  }

  return {
    billable: 'input_video',
    unit: 'second',
    rateUsd: rate,
    dims: { resolution },
    sourceKey: key,
  }
}
