import { afterEach, describe, expect, it, vi } from 'vitest'

import { VIDEO_PRESETS } from '@/core/presets'
import { primaryBinding } from '@/core/presets/common/bindings'
import { IMAGE_PRESETS } from '@/core/presets/image'
import {
  parseImagePricingLines,
  parseVideoPricingSkus,
  PRICE_BILLABLES,
  PRICE_UNITS,
  type PriceLine,
  type PriceLinesResult,
} from '@/core/pricing/lines'

import { loadCatalogSnapshot, loadImageEndpoints } from './helpers/catalog-snapshot'
import { required } from './helpers/required'

function videoLine(key: string, value: unknown): PriceLine {
  const result = parseVideoPricingSkus({ [key]: value })

  expect(result.unknownKeys, key).toEqual([])

  return required(result.lines[0], `${key} line`)
}

function imageLines(pricing: readonly unknown[]): PriceLinesResult {
  const result = parseImagePricingLines(pricing)

  expect(result.unknownKeys).toEqual([])

  return result
}

function lineAtRate(lines: readonly PriceLine[], rateUsd: number): PriceLine {
  const line = lines.find((candidate) => {
    return candidate.rateUsd === rateUsd
  })

  return required(line, `line at ${String(rateUsd)}`)
}

function expectValidLines(lines: readonly PriceLine[], label: string): void {
  expect(lines.length, label).toBeGreaterThan(0)

  expect(
    lines.some((line) => {
      return line.rateUsd > 0
    }),
    label,
  ).toBe(true)

  for (const line of lines) {
    expect(PRICE_BILLABLES, label).toContain(line.billable)
    expect(PRICE_UNITS, label).toContain(line.unit)
    expect(Number.isFinite(line.rateUsd), label).toBe(true)

    // Free input_image lines exist in the snapshot and stay valid at zero.
    const isFreeInputImage = line.billable === 'input_image' && line.rateUsd === 0

    expect(line.rateUsd > 0 || isFreeInputImage, label).toBe(true)
  }
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('video pricing sku parser', () => {
  it('parses FLUX cents per second output and reference lines', () => {
    const output = videoLine('cents_per_second_output_high_720p', '12')
    const reference = videoLine('cents_per_second_reference_low_2K', '28')

    expect(output).toMatchObject({
      billable: 'output',
      unit: 'second',
      rateUsd: 0.12,
      dims: { quality: 'high', resolution: '720p' },
    })

    expect(reference).toMatchObject({
      billable: 'reference_output',
      unit: 'second',
      rateUsd: 0.28,
      dims: { quality: 'low' },
    })
  })

  it('parses duration seconds lines with and without a resolution', () => {
    const withResolution = videoLine('duration_seconds_720p', '0.1')
    const base = videoLine('duration_seconds', '0.13')

    expect(withResolution).toMatchObject({
      billable: 'output',
      unit: 'second',
      rateUsd: 0.1,
      dims: { resolution: '720p' },
    })

    expect(base.billable).toBe('output')
    expect(base.unit).toBe('second')
    expect(base.rateUsd).toBeCloseTo(0.13)
    expect(base.dims.resolution).toBeUndefined()
  })

  it('parses audio duration lines', () => {
    const withResolution = videoLine('duration_seconds_with_audio_720p', '0.069504')
    // A bare audio key bills the model's base tier, so dims keep no resolution.
    const base = videoLine('duration_seconds_with_audio', '0.104256')

    expect(withResolution).toMatchObject({
      billable: 'output',
      unit: 'second',
      dims: { audio: true, resolution: '720p' },
    })

    expect(base.billable).toBe('output')
    expect(base.unit).toBe('second')
    expect(base.rateUsd).toBeCloseTo(0.104256)
    expect(base.dims).toMatchObject({ audio: true })
    expect(base.dims.resolution).toBeUndefined()
  })

  it('parses video token lines with resolution, video input and audio flags', () => {
    const withVideoInput = videoLine('video_tokens_1080p_with_video_input', '0.0000047')
    const withoutAudio = videoLine('video_tokens_without_audio', '0.0000035')
    const tier = videoLine('video_tokens_1080p', '0.0000077')

    expect(withVideoInput).toMatchObject({
      billable: 'output',
      unit: 'token',
      rateUsd: 0.0000047,
      dims: { resolution: '1080p', videoInput: true },
    })

    expect(withoutAudio).toMatchObject({
      billable: 'output',
      unit: 'token',
      rateUsd: 0.0000035,
      dims: { audio: false },
    })

    expect(withoutAudio.dims.resolution).toBeUndefined()

    expect(tier).toMatchObject({
      billable: 'output',
      unit: 'token',
      dims: { resolution: '1080p' },
    })
  })
})

describe('video pricing input and reference parser', () => {
  it('parses input video seconds and reference image lines', () => {
    const inputVideo = videoLine('input_video_seconds_720p', '0.1')
    const references = videoLine('reference_images', 0.04)

    expect(inputVideo).toMatchObject({
      billable: 'input_video',
      unit: 'second',
      rateUsd: 0.1,
      dims: { resolution: '720p' },
    })

    expect(references).toMatchObject({
      billable: 'reference_image',
      unit: 'image',
      rateUsd: 0.04,
      dims: {},
    })
  })

  it('parses video output seconds by resolution and bare video input seconds', () => {
    const output = videoLine('video_output_seconds_720p', '0.08')
    const inputVideo = videoLine('video_input_seconds', '0.08')

    expect(output.billable).toBe('output')
    expect(output.unit).toBe('second')
    expect(output.rateUsd).toBe(0.08)
    expect(output.dims).toEqual({ resolution: '720p' })
    expect(inputVideo.billable).toBe('input_video')
    expect(inputVideo.unit).toBe('second')
    expect(inputVideo.rateUsd).toBe(0.08)
    expect(inputVideo.dims).toEqual({})
  })

  it('rejects malformed video output and input second keys', () => {
    const keys = ['video_output_seconds', 'video_output_seconds_ultra', 'video_input_seconds_ultra']

    const skus = Object.fromEntries(
      keys.map((key) => {
        return [key, '0.08']
      }),
    )

    const result = parseVideoPricingSkus(skus)

    expect(result.unknownKeys).toEqual(keys)
  })
})

describe('image pricing line parser', () => {
  it('parses a FLUX variant into quality and resolution', () => {
    const result = imageLines([
      { billable: 'output_image', unit: 'image', cost_usd: 0.045, variant: 'high_2k' },
    ])

    const line = required(result.lines[0], 'flux line')

    expect(line).toMatchObject({
      billable: 'output',
      unit: 'image',
      rateUsd: 0.045,
      dims: { quality: 'high', resolution: '2k' },
    })
  })

  it('parses Seedream high, ultra and base variants', () => {
    const snapshot = loadCatalogSnapshot()

    const file = required(
      loadImageEndpoints(snapshot.dir, 'bytedance-seed/seedream-5-5'),
      'seedream endpoints',
    )

    const endpoint = required(file.endpoints[0], 'seedream endpoint')
    const lines = imageLines(endpoint.pricing).lines

    expect(lineAtRate(lines, 0.02).dims).toMatchObject({})
    expect(lineAtRate(lines, 0.02).dims.quality).toBeUndefined()
    expect(lineAtRate(lines, 0.035).dims).toMatchObject({ quality: 'high' })
    expect(lineAtRate(lines, 0.079).dims).toMatchObject({ quality: 'ultra' })

    expect(lineAtRate(lines, 0.008)).toMatchObject({
      billable: 'input_image',
      unit: 'image',
    })
  })

  it('parses GPT Image output and input token lines', () => {
    const snapshot = loadCatalogSnapshot()

    const file = required(
      loadImageEndpoints(snapshot.dir, 'openai/gpt-image-2.6-flare'),
      'gpt endpoints',
    )

    const endpoint = required(file.endpoints[0], 'gpt endpoint')
    const lines = imageLines(endpoint.pricing).lines

    expect(lineAtRate(lines, 0.00003)).toMatchObject({ billable: 'output', unit: 'token' })
    expect(lineAtRate(lines, 0.000005)).toMatchObject({ billable: 'input_text', unit: 'token' })
    expect(lineAtRate(lines, 0.000008)).toMatchObject({ billable: 'input_image', unit: 'token' })
  })
})

describe('snapshot pricing line coverage', () => {
  it('parses every pricing key of the shipped video presets', () => {
    const snapshot = loadCatalogSnapshot()

    expect(VIDEO_PRESETS).toHaveLength(12)

    for (const preset of VIDEO_PRESETS) {
      const modelId = primaryBinding(preset).modelId
      const model = required(snapshot.videoById.get(modelId), `${preset.id} model`)
      const result = parseVideoPricingSkus(model.pricing_skus ?? {})

      expect(result.unknownKeys, preset.id).toEqual([])
      expectValidLines(result.lines, preset.id)
    }
  })

  it('parses every endpoint pricing line of the shipped image presets', () => {
    const snapshot = loadCatalogSnapshot()

    expect(IMAGE_PRESETS).toHaveLength(18)

    for (const preset of IMAGE_PRESETS) {
      const modelId = primaryBinding(preset).modelId
      const file = required(loadImageEndpoints(snapshot.dir, modelId), `${preset.id} endpoints`)
      const lines: PriceLine[] = []

      for (const endpoint of file.endpoints) {
        const result = parseImagePricingLines(endpoint.pricing)

        expect(result.unknownKeys, preset.id).toEqual([])
        lines.push(...result.lines)
      }

      expectValidLines(lines, preset.id)
    }
  })

  it('reports unknown keys and logs each one once', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {
      return
    })

    const videoKey = 'unknown_video_key_for_test'
    const videoResult = parseVideoPricingSkus({ [videoKey]: '1' })

    expect(videoResult.unknownKeys).toEqual([videoKey])
    parseVideoPricingSkus({ [videoKey]: '2' })
    expect(warn).toHaveBeenCalledTimes(1)
    expect(String(warn.mock.calls[0]?.[0])).toContain(videoKey)

    warn.mockClear()

    const imageBillable = 'unknown_image_billable_for_test'

    const imageResult = parseImagePricingLines([
      { billable: imageBillable, unit: 'image', cost_usd: 1 },
    ])

    expect(imageResult.unknownKeys).toHaveLength(1)
    expect(imageResult.unknownKeys[0]).toContain(imageBillable)
    parseImagePricingLines([{ billable: imageBillable, unit: 'image', cost_usd: 2 }])
    expect(warn).toHaveBeenCalledTimes(1)
    expect(String(warn.mock.calls[0]?.[0])).toContain(imageBillable)
  })
})
