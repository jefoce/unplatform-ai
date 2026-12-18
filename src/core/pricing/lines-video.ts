import { isEmpty, isNil } from 'lodash-es'
import { z } from 'zod'

import { isKeyOf } from '../guards'
import type { PriceBillable, PriceDims, PriceLine, PriceLinesResult } from './line-types'
import { warnUnknownKey } from './lines-warn'

interface VideoKeyParser {
  (key: string, value: unknown): PriceLine | null
}

const RateValueSchema = z.union([z.number(), z.string().trim().min(1)])

const CENTS_PER_SECOND_PATTERN = /^cents_per_second_(output|reference)_(low|high)_(.+)$/u
const AUDIO_DURATION_PATTERN = /^duration_seconds_with_audio(?:_(.+))?$/u
const DURATION_SECONDS_PATTERN = /^duration_seconds(?:_(.+))?$/u
const INPUT_VIDEO_SECONDS_PATTERN = /^input_video_seconds_(.+)$/u
const VIDEO_RESOLUTION_PATTERN = /^(?:[0-9]+(?:\.[0-9]+)?k|[0-9]+p)$/u

const CENTS_BILLABLE_MAP = {
  output: 'output',
  reference: 'reference_output',
} as const satisfies Record<string, PriceBillable>

const VIDEO_TOKENS_PREFIX = 'video_tokens'
const VIDEO_INPUT_SUFFIX = '_with_video_input'
const NO_AUDIO_SUFFIX = '_without_audio'

function usdRate(value: unknown): number | null {
  const parsed = RateValueSchema.safeParse(value)

  if (!parsed.success) {
    return null
  }

  const numeric = Number(parsed.data)

  if (!Number.isFinite(numeric) || numeric < 0) {
    return null
  }

  return numeric
}

function normalizedVideoResolution(rawResolution: string): string | null {
  const lower = rawResolution.toLowerCase()

  if (!VIDEO_RESOLUTION_PATTERN.test(lower)) {
    return null
  }

  return lower
}

function centsPerSecondLine(key: string, value: unknown): PriceLine | null {
  const match = CENTS_PER_SECOND_PATTERN.exec(key)

  if (isNil(match)) {
    return null
  }

  const [, source, quality, rawResolution] = match

  if (isNil(source) || isNil(quality) || isNil(rawResolution)) {
    return null
  }

  if (!isKeyOf(CENTS_BILLABLE_MAP, source)) {
    return null
  }

  const resolution = normalizedVideoResolution(rawResolution)
  const rate = usdRate(value)

  if (isNil(resolution) || isNil(rate)) {
    return null
  }

  return {
    billable: CENTS_BILLABLE_MAP[source],
    unit: 'second',
    rateUsd: rate / 100,
    dims: { quality, resolution },
    sourceKey: key,
  }
}

/**
 * Bare duration keys bill the model base tier: Gemini Omni bare with_audio is
 * 1080p and Hailuo 3 bare is 2K. Resolution stays unset for the calculator to
 * map per preset.
 */
function audioDurationLine(key: string, value: unknown): PriceLine | null {
  const match = AUDIO_DURATION_PATTERN.exec(key)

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
      billable: 'output',
      unit: 'second',
      rateUsd: rate,
      dims: { audio: true },
      sourceKey: key,
    }
  }

  const resolution = normalizedVideoResolution(rawResolution)

  if (isNil(resolution)) {
    return null
  }

  return {
    billable: 'output',
    unit: 'second',
    rateUsd: rate,
    dims: { audio: true, resolution },
    sourceKey: key,
  }
}

function durationSecondsLine(key: string, value: unknown): PriceLine | null {
  const match = DURATION_SECONDS_PATTERN.exec(key)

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
      billable: 'output',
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
    billable: 'output',
    unit: 'second',
    rateUsd: rate,
    dims: { resolution },
    sourceKey: key,
  }
}

function videoTokenLine(key: string, value: unknown): PriceLine | null {
  if (key !== VIDEO_TOKENS_PREFIX && !key.startsWith(`${VIDEO_TOKENS_PREFIX}_`)) {
    return null
  }

  const rate = usdRate(value)

  if (isNil(rate)) {
    return null
  }

  const dims: PriceDims = {}
  let rest = key.slice(VIDEO_TOKENS_PREFIX.length)

  if (rest.endsWith(VIDEO_INPUT_SUFFIX)) {
    dims.videoInput = true

    rest = rest.slice(0, -VIDEO_INPUT_SUFFIX.length)
  } else if (rest.endsWith(NO_AUDIO_SUFFIX)) {
    dims.audio = false

    rest = rest.slice(0, -NO_AUDIO_SUFFIX.length)
  }

  if (!isEmpty(rest)) {
    if (!rest.startsWith('_')) {
      return null
    }

    const resolution = normalizedVideoResolution(rest.slice(1))

    if (isNil(resolution)) {
      return null
    }

    dims.resolution = resolution
  }

  return {
    billable: 'output',
    unit: 'token',
    rateUsd: rate,
    dims,
    sourceKey: key,
  }
}

function inputVideoSecondsLine(key: string, value: unknown): PriceLine | null {
  const match = INPUT_VIDEO_SECONDS_PATTERN.exec(key)

  if (isNil(match)) {
    return null
  }

  const rawResolution = match[1]
  const rate = usdRate(value)

  if (isNil(rawResolution) || isNil(rate)) {
    return null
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

function referenceImagesLine(key: string, value: unknown): PriceLine | null {
  if (key !== 'reference_images') {
    return null
  }

  const rate = usdRate(value)

  if (isNil(rate)) {
    return null
  }

  return {
    billable: 'reference_image',
    unit: 'image',
    rateUsd: rate,
    dims: {},
    sourceKey: key,
  }
}

const VIDEO_KEY_PARSERS: readonly VideoKeyParser[] = [
  centsPerSecondLine,
  audioDurationLine,
  durationSecondsLine,
  videoTokenLine,
  inputVideoSecondsLine,
  referenceImagesLine,
]

function parseVideoKey(key: string, value: unknown): PriceLine | null {
  for (const parser of VIDEO_KEY_PARSERS) {
    const line = parser(key, value)

    if (!isNil(line)) {
      return line
    }
  }

  return null
}

export function parseVideoPricingSkusLines(skus: Record<string, unknown>): PriceLinesResult {
  const lines: PriceLine[] = []
  const unknownKeys: string[] = []

  for (const [key, value] of Object.entries(skus)) {
    const line = parseVideoKey(key, value)

    if (isNil(line)) {
      unknownKeys.push(key)
      warnUnknownKey(key)
    } else {
      lines.push(line)
    }
  }

  return { lines, unknownKeys }
}
