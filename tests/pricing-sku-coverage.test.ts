import { isNil } from 'lodash-es'
import { describe, expect, it } from 'vitest'

import { isOneOf } from '@/core/guards'
import { VIDEO_PRESETS } from '@/core/presets'
import { findImagePreset } from '@/core/presets/image'
import type { Resolution, VideoPreset } from '@/core/presets/video/types'
import { imagePriceContext } from '@/core/pricing/image-context'
import { quote, type VideoQuoteContext } from '@/core/pricing/quote'
import type { SkuTable } from '@/core/pricing/types'
import type { ImageGenerationInput } from '@/core/schemas/image-record'

const LISTED_VIDEO_IDS = [
  'gemini-omni-1.2-flash',
  'flux-3-1-video',
  'minimax-h3',
  'happywan',
  'seedance-2.0',
  'seedance-2.0-mini',
  'seedance-2.5',
  'seedance-2.5-flash',
] as const

const LISTED_IMAGE_IDS = [
  'gemini-nano-banana-2.1',
  'gpt-image-2.6-sunburst',
  'seedream-5-0-flash',
  'seedream-5-0-lite',
  'seedream-5-0-pro',
  'seedream-5-5',
] as const

function imageWithRefs(presetId: string, refs: number): ImageGenerationInput {
  return {
    presetId,
    prompt: '',
    count: 1,
    aspectRatio: '1:1',
    resolution: null,
    quality: null,
    background: null,
    references: Array.from({ length: refs }, (_, index) => {
      return `00000000-0000-4000-8000-00000000000${String(index + 2)}`
    }),
    seed: null,
  }
}

function imageQuote(presetId: string, refs: number): number | null {
  const preset = findImagePreset(presetId)

  if (preset === null) {
    throw new Error(`Missing image preset ${presetId}`)
  }

  const input = imageWithRefs(presetId, refs)

  const result = quote({
    preset,
    binding: preset.bindings[0],
    ctx: imagePriceContext({ preset, input }),
  })

  return result?.total ?? null
}

function videoQuote(preset: VideoPreset, referenceSeconds: number): number | null {
  const ctx: VideoQuoteContext = {
    kind: 'video',
    resolution: preset.defaultResolution,
    aspect: preset.defaultAspectRatio,
    audio: false,
    hasVideoInput: false,
    duration: preset.duration.default,
    referenceSeconds,
  }

  const result = quote({ preset, binding: preset.bindings[0], ctx })

  return result?.total ?? null
}

interface ImageTotalParams {
  presetId: string
  refs: number
  promptChars: number
  skus?: SkuTable
}

function imageTotalWithRates(params: ImageTotalParams): number | null {
  const { presetId, refs, promptChars, skus } = params
  const preset = findImagePreset(presetId)

  if (preset === null) {
    throw new Error(`Missing image preset ${presetId}`)
  }

  const input = imageWithRefs(presetId, refs)

  const result = quote({
    preset,
    binding: preset.bindings[0],
    ctx: imagePriceContext({ preset, input, promptChars }),
    ...(isNil(skus) ? {} : { skus }),
  })

  return result?.total ?? null
}

interface FixedVideoRow {
  resolution: Resolution
  duration: number
  expected: number
}

function videoTotalAtDuration(
  presetId: string,
  resolution: Resolution,
  duration: number,
): number | null {
  const preset = VIDEO_PRESETS.find((entry) => {
    return entry.id === presetId
  })

  if (preset === undefined) {
    throw new Error(`Missing video preset ${presetId}`)
  }

  const ctx: VideoQuoteContext = {
    kind: 'video',
    resolution,
    aspect: preset.defaultAspectRatio,
    audio: false,
    hasVideoInput: false,
    duration,
    referenceSeconds: 0,
  }

  const result = quote({ preset, binding: preset.bindings[0], ctx })

  return result?.total ?? null
}

describe('every listed image SKU prices', () => {
  it.each(LISTED_IMAGE_IDS)('prices %s', (presetId) => {
    expect(imageQuote(presetId, 0)).not.toBeNull()
  })

  it.each(['seedream-5-0-pro', 'seedream-5-5'])('bills a reference image for %s', (presetId) => {
    const plain = imageQuote(presetId, 0)
    const withRef = imageQuote(presetId, 2)

    if (isNil(plain) || isNil(withRef)) {
      throw new Error(`Missing image quote for ${presetId}`)
    }

    expect(withRef).toBeGreaterThan(plain)
  })
})

describe('every listed video SKU prices', () => {
  const listed = VIDEO_PRESETS.filter((preset) => {
    return isOneOf(LISTED_VIDEO_IDS, preset.id)
  })

  it('covers every listed video model', () => {
    expect(listed).toHaveLength(LISTED_VIDEO_IDS.length)
  })

  it.each(
    listed.map((preset) => {
      return preset.id
    }),
  )('prices %s', (presetId) => {
    const preset = VIDEO_PRESETS.find((entry) => {
      return entry.id === presetId
    })

    if (preset === undefined) {
      throw new Error(`Missing video preset ${presetId}`)
    }

    expect(videoQuote(preset, 0)).not.toBeNull()
  })

  it.each(
    listed.map((preset) => {
      return preset.id
    }),
  )('bills reference video seconds for %s the way its SKU declares', (presetId) => {
    const preset = VIDEO_PRESETS.find((entry) => {
      return entry.id === presetId
    })

    if (preset === undefined) {
      throw new Error(`Missing video preset ${presetId}`)
    }

    const factor = preset.bindings[0].pricing.referenceVideoFactor ?? 0
    const plain = videoQuote(preset, 0)
    const withRef = videoQuote(preset, 2)

    if (isNil(plain) || isNil(withRef)) {
      throw new Error(`Missing video quote for ${presetId}`)
    }

    if (factor > 0) {
      expect(withRef).toBeGreaterThan(plain)
    } else {
      expect(withRef).toBe(plain)
    }
  })
})

describe('fixed video duration price table', () => {
  const rows: readonly FixedVideoRow[] = [
    { resolution: '720p', duration: 2, expected: 0.26 },
    { resolution: '720p', duration: 4, expected: 0.52 },
    { resolution: '1080p', duration: 2, expected: 0.26 },
    { resolution: '1080p', duration: 4, expected: 0.52 },
    { resolution: '720p', duration: 5, expected: 0.65 },
  ]

  for (const row of rows) {
    it(`prices MiniMax H3 ${row.resolution} at ${String(row.duration)} s`, () => {
      const actual = videoTotalAtDuration('minimax-h3', row.resolution, row.duration)

      expect(actual).toBeCloseTo(row.expected, 8)
    })
  }
})

interface ImageTokenRow {
  name: string
  refs: number
  promptChars: number
  skus?: SkuTable
  expected: number
}

describe('image token input price table', () => {
  const liveSkus: SkuTable = {
    output_image_base_token: 0.00003,
    input_image_base_token: 0.000004,
    input_text_base_token: 0.000002,
  }

  const rows: readonly ImageTokenRow[] = [
    {
      name: 'bills refs with live input image rates',
      refs: 2,
      promptChars: 0,
      skus: liveSkus,
      expected: 0.035664,
    },
    {
      name: 'bills prompt with live text rates',
      refs: 0,
      promptChars: 40,
      skus: liveSkus,
      expected: 0.03362,
    },
    {
      name: 'bills refs from the preset fallback',
      refs: 2,
      promptChars: 0,
      expected: 0.034632,
    },
    {
      name: 'bills prompt from the preset fallback',
      refs: 0,
      promptChars: 40,
      expected: 0.03361,
    },
    {
      name: 'bills refs and prompt when live omits input rates',
      refs: 2,
      promptChars: 40,
      skus: { output_image_base_token: 0.00003 },
      expected: 0.034642,
    },
  ]

  for (const row of rows) {
    it(row.name, () => {
      const actual = imageTotalWithRates({
        presetId: 'gemini-nano-banana-2.1',
        refs: row.refs,
        promptChars: row.promptChars,
        skus: row.skus,
      })

      expect(actual).toBeCloseTo(row.expected, 8)
    })
  }
})
