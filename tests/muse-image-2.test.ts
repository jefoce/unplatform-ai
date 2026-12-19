import { isNil } from 'lodash-es'
import { describe, expect, it } from 'vitest'

import { canTakeMask, imageMaskRefMax, maskTransportForPreset } from '@/core/mask/images'
import { primaryBinding } from '@/core/presets/common/bindings'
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
    resolution: null,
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
      resolution: null,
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
  expect(preset.outputSizes).toBeUndefined()
  expect(primaryBinding(preset).modelId).toBe(MODEL_ID)
  expect(preset.resolutions).toBeNull()
  expect(preset.defaultResolution).toBeNull()
  expect(preset.qualities).toBeNull()
  expect(preset.defaultQuality).toBeNull()
  expect(preset.backgrounds).toBeNull()
  expect(preset.defaultBackground).toBeNull()
  expect(preset.seed).toBe(false)
  expect(preset.params).toEqual(['n', 'aspect_ratio', 'input_references'])
  expect(preset.maxN).toBe(10)
  expect(preset.referenceMax).toBe(10)
  expect(preset.referenceLimits).toEqual(IMAGE_REFERENCE_LIMITS)
  expect(preset.promptMaxChars).toBe(IMAGE_PROMPT_MAX_CHARS)
  expect(preset.refLabel).toBe('image {n}')
  expect(preset.aspectRatios).toEqual(META_IMAGE_RATIOS)
  expect(preset.defaultAspectRatio).toBe('1:1')
}

function checkModelParameters(): void {
  const model = snapshot.imageById.get(MODEL_ID)
  const supported = model?.supported_parameters ?? {}

  expect(supported.aspect_ratio?.values?.map(String)).toEqual(META_IMAGE_RATIOS)
  expect(supported.n).toMatchObject({ min: 1, max: 10 })
  expect(supported.input_references).toMatchObject({ min: 0, max: 10 })
  expect(supported.output_format?.values?.map(String)).toEqual(['png', 'jpeg', 'webp'])
  expect(supported.quality).toBeUndefined()
  expect(supported.background).toBeUndefined()
  expect(supported.seed).toBeUndefined()
}

function checkEndpointSnapshot(): void {
  const endpoint = endpointFile?.endpoints[0]

  expect(endpoint?.provider_slug).toBe('meta')

  expect(endpoint?.supported_parameters?.aspect_ratio?.values?.map(String)).toEqual(
    META_IMAGE_RATIOS,
  )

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

  it('accepts all 27 snapshot aspects and rejects auto', () => {
    const preset = musePreset()

    for (const aspectRatio of META_IMAGE_RATIOS) {
      expect(validateImageInput(preset, baseInput({ aspectRatio })), aspectRatio).toEqual([])
    }

    expect(validateImageInput(preset, baseInput({ aspectRatio: 'auto' }))).toEqual([
      { type: 'text', text: 'Aspect ratio is not supported by this model' },
    ])
  })

  it('sends only n, aspect_ratio and input_references', () => {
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
        references: ['ref-1', 'ref-2'],
      }),
      references,
    })

    expect(body.aspect_ratio).toBe('19.5:9')
    expect(body.n).toBe(4)
    expect(body.input_references).toHaveLength(2)

    expect(
      body.input_references?.map((part) => {
        return part.image_url.url
      }),
    ).toEqual(['data:image/png;base64,AAAA', 'data:image/png;base64,BBBB'])

    expect(body.prompt).toBe('a cat with image 1 and image 2')
    expect(body.resolution).toBeUndefined()
    expect(body.quality).toBeUndefined()
    expect(body.background).toBeUndefined()
    expect(body.seed).toBeUndefined()
    expect(Object.hasOwn(body, 'output_format')).toBe(false)
  })
})

describe('Muse Image 2 pricing', () => {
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
