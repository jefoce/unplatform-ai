import { isNil } from 'lodash-es'
import { describe, expect, it } from 'vitest'

/* eslint-disable max-lines -- snapshot facts and pricing matrix stay in one suite */
import { canTakeMask, imageMaskRefMax, maskTransportForPreset } from '@/core/mask/images'
import { primaryBinding } from '@/core/presets/common/bindings'
import { imageResolutionPixels } from '@/core/presets/common/display'
import { IMAGE_PROMPT_MAX_CHARS, IMAGE_REFERENCE_LIMITS } from '@/core/presets/common/options'
import { findImagePreset } from '@/core/presets/image'
import { META_IMAGE_RATIOS } from '@/core/presets/image/meta/family'
import type { ImagePreset } from '@/core/presets/image/types'
import { parseImagePricingLines } from '@/core/pricing/lines'
import { imageQuoteContext, quote } from '@/core/pricing/quote'
import type { Quote } from '@/core/pricing/types'
import type { ImageGenerationInput } from '@/core/schemas/image-record'
import { validateImageInput } from '@/core/validation/image'
import { buildImageBody } from '@/server/providers/openrouter/images'

import { loadCatalogSnapshot } from './helpers/catalog-snapshot'

const MODEL_ID = 'meta/muse-image-2'

const SNAPSHOT_ASPECTS = [
  '1:1',
  '1:2',
  '1:3',
  '1:4',
  '2:1',
  '2:3',
  '3:1',
  '2.35:1',
  '3:2',
  '3:4',
  '4:1',
  '4:3',
  '4:5',
  '5:2',
  '5:4',
  '5:7',
  '7:5',
  '9:16',
  '16:9',
  '9:19.5',
  '19.5:9',
  '9:20',
  '20:9',
  '9:21',
  '21:9',
] as const

const SNAPSHOT_RESOLUTIONS = ['512', '768', '1K', '1.5K', '2K', '2.5K', '3.5K', '4K'] as const

const RESOLUTION_SIDE: Record<string, number> = {
  '512': 512,
  '768': 768,
  '1K': 1024,
  '1.5K': 1536,
  '2K': 2048,
  '2.5K': 2560,
  '3.5K': 3584,
  '4K': 4096,
}

function evenSide(value: number): number {
  return Math.round(value / 2) * 2
}

function expectedSize(resolution: string, aspect: string): string {
  const [rawWidth, rawHeight] = aspect.split(':').map(Number)
  const width = rawWidth ?? 1
  const height = rawHeight ?? 1
  const shortSide = RESOLUTION_SIDE[resolution] ?? 0

  if (width >= height) {
    return `${String(evenSide((shortSide * width) / height))}x${String(shortSide)}`
  }

  return `${String(shortSide)}x${String(evenSide((shortSide * height) / width))}`
}

const snapshot = loadCatalogSnapshot()
const endpointFile = snapshot.imageEndpoints.get(MODEL_ID)
const rawLines = endpointFile?.endpoints[0]?.pricing ?? []
const parsed = parseImagePricingLines(rawLines)
const liveLines = parsed.lines

function musePreset(): ImagePreset {
  const preset = findImagePreset('muse-image-2')

  if (isNil(preset)) {
    throw new Error('muse-image-2 is not registered')
  }

  return preset
}

function baseInput(overrides: Partial<ImageGenerationInput> = {}): ImageGenerationInput {
  return {
    presetId: 'muse-image-2',
    prompt: 'a cat',
    count: 1,
    aspectRatio: '1:1',
    resolution: '1K',
    quality: null,
    background: null,
    references: [],
    seed: null,
    ...overrides,
  }
}

function liveQuoteFor(params: {
  count: number
  aspectRatio: string
  references: number
  resolution?: string
}): Quote | null {
  const preset = musePreset()

  const references = Array.from({ length: params.references }, (_value, index) => {
    return `ref-${String(index)}`
  })

  return quote({
    preset,
    binding: primaryBinding(preset),
    ctx: imageQuoteContext(preset, {
      count: params.count,
      aspectRatio: params.aspectRatio,
      resolution: params.resolution ?? '1K',
      quality: null,
      background: null,
      references,
      promptChars: 20,
    }),
    lines: liveLines,
  })
}

function expectExactLiveQuote(result: Quote | null, expected: number, label: string): number {
  if (isNil(result)) {
    throw new Error(`missing live quote: ${label}`)
  }

  expect(result.total, label).toBeCloseTo(expected, 10)
  expect(result.isApproximate, label).toBe(false)
  expect(result.reason ?? null, label).toBeNull()

  return result.total
}

function checkPresetSettings(): void {
  const preset = musePreset()

  expect(preset.id).toBe('muse-image-2')
  expect(preset.title).toBe('Muse Image 2')
  expect(preset.family).toBe('meta')
  expect(preset.icon).toBe('sparkles')
  expect(preset.outputSizes).toBeDefined()
  expect(primaryBinding(preset).modelId).toBe(MODEL_ID)

  expect(
    preset.resolutions?.map((option) => {
      return option.value
    }),
  ).toEqual(SNAPSHOT_RESOLUTIONS)

  expect(preset.defaultResolution).toBe('1K')
  expect(preset.qualities).toBeNull()
  expect(preset.defaultQuality).toBeNull()
  expect(preset.backgrounds).toBeNull()
  expect(preset.defaultBackground).toBeNull()
  expect(preset.seed).toBe(false)
  expect(preset.params).toEqual(['n', 'aspect_ratio', 'resolution', 'input_references'])
  expect(preset.params).not.toContain('size')
  expect(preset.maxN).toBe(10)
  expect(preset.referenceMax).toBe(10)
  expect(preset.referenceLimits).toEqual(IMAGE_REFERENCE_LIMITS)
  expect(preset.promptMaxChars).toBe(IMAGE_PROMPT_MAX_CHARS)
  expect(preset.refLabel).toBe('image {n}')
  expect(preset.aspectRatios).toEqual(SNAPSHOT_ASPECTS)
  expect(preset.aspectRatios).toEqual(META_IMAGE_RATIOS)
  expect(preset.aspectRatios).toHaveLength(25)
  expect(preset.aspectRatios).not.toContain('1:8')
  expect(preset.aspectRatios).not.toContain('8:1')
  expect(preset.defaultAspectRatio).toBe('1:1')

  for (const resolution of SNAPSHOT_RESOLUTIONS) {
    for (const aspect of SNAPSHOT_ASPECTS) {
      const size = preset.outputSizes?.[resolution]?.[aspect]

      expect(size, `${resolution} ${aspect}`).toBe(expectedSize(resolution, aspect))
    }
  }

  expect(preset.outputSizes?.['1K']?.['16:9']).toBe('1820x1024')
  expect(preset.outputSizes?.['1K']?.['1:1']).toBe('1024x1024')

  expect(imageResolutionPixels({ preset, resolution: '1K', aspect: '16:9' })).toBe(1820 * 1024)
  expect(imageResolutionPixels({ preset, resolution: '4K', aspect: '1:1' })).toBe(4096 * 4096)
}

function checkModelParameters(): void {
  const model = snapshot.imageById.get(MODEL_ID)
  const supported = model?.supported_parameters

  expect(supported).toMatchObject({
    resolution: { values: [...SNAPSHOT_RESOLUTIONS] },
    aspect_ratio: { values: [...SNAPSHOT_ASPECTS] },
    n: { min: 1, max: 10 },
    input_references: { min: 0, max: 10 },
    output_format: { values: ['png', 'jpeg', 'webp'] },
    size: { type: 'boolean' },
  })

  expect(isNil(supported?.resolution?.default)).toBe(true)
  expect(supported?.quality).toBeUndefined()
  expect(supported?.background).toBeUndefined()
  expect(supported?.seed).toBeUndefined()
}

function checkEndpointSnapshot(): void {
  const endpoint = endpointFile?.endpoints[0]

  expect(endpoint).toMatchObject({
    provider_slug: 'meta',
    supported_parameters: {
      resolution: { values: [...SNAPSHOT_RESOLUTIONS] },
      aspect_ratio: { values: [...SNAPSHOT_ASPECTS] },
      size: { type: 'boolean' },
    },
  })

  expect(rawLines).toHaveLength(1)
  expect(rawLines[0]).toMatchObject({ billable: 'output_image', unit: 'image', cost_usd: 0.01 })
}

describe('Muse Image 2 snapshot facts', () => {
  it('registers the Meta family preset settings', () => {
    checkPresetSettings()
  })

  it('matches the live supported parameters', () => {
    checkModelParameters()
  })

  it('matches the live endpoint pricing line', () => {
    checkEndpointSnapshot()
  })
})

describe('Muse Image 2 controls and request', () => {
  it('uses guide masks with free reference slots', () => {
    const preset = musePreset()

    expect(preset.maskTransport).toBe('guide')
    expect(isNil(preset.maskMax)).toBe(true)
    expect(isNil(preset.maskPrompts)).toBe(true)
    expect(canTakeMask(preset)).toBe(true)
    expect(maskTransportForPreset(preset, 1)).toBe('guide')
    expect(imageMaskRefMax(preset)).toBe(8)
  })

  it('accepts all 25 snapshot aspects and rejects auto and 1:8 or 8:1', () => {
    const preset = musePreset()

    for (const aspectRatio of SNAPSHOT_ASPECTS) {
      expect(validateImageInput(preset, baseInput({ aspectRatio })), aspectRatio).toEqual([])
    }

    for (const aspectRatio of ['auto', '1:8', '8:1']) {
      expect(validateImageInput(preset, baseInput({ aspectRatio }))).toEqual([
        { type: 'text', text: 'Aspect ratio is not supported by this model' },
      ])
    }
  })

  it('accepts all 8 snapshot resolutions and rejects others', () => {
    const preset = musePreset()

    for (const resolution of SNAPSHOT_RESOLUTIONS) {
      expect(validateImageInput(preset, baseInput({ resolution })), resolution).toEqual([])
    }

    expect(validateImageInput(preset, baseInput({ resolution: null }))).toEqual([
      { type: 'text', text: 'Choose a resolution' },
    ])

    expect(validateImageInput(preset, baseInput({ resolution: '8K' }))).toEqual([
      { type: 'text', text: 'Resolution is not supported by this model' },
    ])
  })

  it('sends only n, aspect_ratio, resolution and input_references', () => {
    const preset = musePreset()

    const references = [
      { id: 'ref-1', dataUrl: 'data:image/png;base64,AAAA' },
      { id: 'ref-2', dataUrl: 'data:image/png;base64,BBBB' },
    ]

    const body = buildImageBody({
      preset,
      input: baseInput({
        prompt: 'a cat with @Image 1 and @Image 2',
        count: 4,
        aspectRatio: '19.5:9',
        resolution: '2K',
        references: ['ref-1', 'ref-2'],
      }),
      references,
    })

    expect(body.aspect_ratio).toBe('19.5:9')
    expect(body.resolution).toBe('2K')
    expect(body.n).toBe(4)
    expect(body.input_references).toHaveLength(2)

    expect(
      body.input_references?.map((part) => {
        return part.image_url.url
      }),
    ).toEqual(['data:image/png;base64,AAAA', 'data:image/png;base64,BBBB'])

    expect(body.prompt).toBe('a cat with image 1 and image 2')
    expect(body.quality).toBeUndefined()
    expect(body.background).toBeUndefined()
    expect(body.seed).toBeUndefined()
    expect(Object.hasOwn(body, 'size')).toBe(false)
    expect(Object.hasOwn(body, 'output_format')).toBe(false)
  })
})

describe('Muse Image 2 pricing lines', () => {
  it('parses the flat output_image line and keeps references free', () => {
    const preset = musePreset()
    const fallback = preset.bindings[0].pricing.fallback

    expect(parsed.unknownKeys).toEqual([])
    expect(liveLines).toHaveLength(1)

    expect(liveLines[0]).toMatchObject({
      billable: 'output',
      unit: 'image',
      rateUsd: 0.01,
      dims: {},
    })

    expect(Object.keys(fallback)).toEqual(['output_image_base_image'])
    expect(fallback.output_image_base_image).toBe(0.01)
    expect('input_image_base_image' in fallback).toBe(false)

    expect(preset.bindings[0].pricing.billing).toMatchObject({
      kind: 'imagePerImage',
      referenceImages: null,
    })
  })
})

describe('Muse Image 2 pricing', () => {
  it('prices n=1 at 0.01, n=4 at 0.04 and n=10 at 0.10 exact with no approximate flag', () => {
    const one = liveQuoteFor({ count: 1, aspectRatio: '1:1', references: 0 })
    const four = liveQuoteFor({ count: 4, aspectRatio: '1:1', references: 0 })
    const ten = liveQuoteFor({ count: 10, aspectRatio: '1:1', references: 0 })

    expectExactLiveQuote(one, 0.01, 'n=1')
    expectExactLiveQuote(four, 0.04, 'n=4')
    expectExactLiveQuote(ten, 0.1, 'n=10')
    expect(one?.perUnit).toBeCloseTo(0.01, 10)
    expect(four?.perUnit).toBeCloseTo(0.01, 10)
    expect(ten?.perUnit).toBeCloseTo(0.01, 10)
  })

  it('keeps every resolution and aspect at the flat 0.01 exact price', () => {
    for (const resolution of SNAPSHOT_RESOLUTIONS) {
      for (const aspectRatio of SNAPSHOT_ASPECTS) {
        const live = liveQuoteFor({
          count: 1,
          aspectRatio,
          resolution,
          references: 0,
        })

        expectExactLiveQuote(live, 0.01, `${resolution} ${aspectRatio}`)
      }
    }
  })

  it('keeps every resolution within 10 percent of the flat fallback', () => {
    const preset = musePreset()

    for (const resolution of SNAPSHOT_RESOLUTIONS) {
      const live = liveQuoteFor({ count: 1, aspectRatio: '1:1', resolution, references: 0 })

      const fallback = quote({
        preset,
        binding: primaryBinding(preset),
        ctx: imageQuoteContext(preset, {
          ...baseInput({ resolution }),
          promptChars: 20,
        }),
      })

      const liveTotal = expectExactLiveQuote(live, 0.01, resolution)

      expect(fallback?.source).toBe('fallback')
      expect(fallback?.total).toBeCloseTo(0.01, 10)

      expect(Math.abs(liveTotal - (fallback?.total ?? 0))).toBeLessThanOrEqual(
        (fallback?.total ?? 0) * 0.1,
      )
    }
  })

  it('keeps references free and the fallback within 10 percent', () => {
    const preset = musePreset()

    for (let references = 0; references <= 10; references += 1) {
      const live = liveQuoteFor({ count: 1, aspectRatio: '1:1', references })

      const fallback = quote({
        preset,
        binding: primaryBinding(preset),
        ctx: imageQuoteContext(preset, {
          ...baseInput({ references: Array(references).fill('ref') }),
          promptChars: 20,
        }),
      })

      const liveTotal = expectExactLiveQuote(live, 0.01, `refs=${String(references)}`)

      expect(fallback?.source).toBe('fallback')

      expect(Math.abs(liveTotal - (fallback?.total ?? 0))).toBeLessThanOrEqual(
        (fallback?.total ?? 0) * 0.1,
      )
    }
  })
})
