import { isNil } from 'lodash-es'
import { describe, expect, it } from 'vitest'

import { primaryBinding } from '@/core/presets/common/bindings'
import { findImagePreset } from '@/core/presets/image'
import type { ImagePreset } from '@/core/presets/image/types'
import { parseImagePricingLines } from '@/core/pricing/lines'
import { imageQuoteContext, quote } from '@/core/pricing/quote'
import type { Quote } from '@/core/pricing/types'

import { loadCatalogSnapshot } from './helpers/catalog-snapshot'

const MODEL_ID = 'meta/muse-image-2'
const snapshot = loadCatalogSnapshot()
const endpointFile = snapshot.imageEndpoints.get(MODEL_ID)
const lines = parseImagePricingLines(endpointFile?.endpoints[0]?.pricing ?? []).lines

function musePreset(): ImagePreset {
  const preset = findImagePreset('muse-image-2')

  if (isNil(preset)) {
    throw new Error('muse-image-2 is not registered')
  }

  return preset
}

function quoteFor(
  preset: ImagePreset,
  params: { count: number; aspectRatio: string; references: number; resolution: string },
) {
  const binding = primaryBinding(preset)

  const references = Array.from({ length: params.references }, (_value, index) => {
    return `ref-${String(index)}`
  })

  const ctx = imageQuoteContext(preset, {
    count: params.count,
    aspectRatio: params.aspectRatio,
    resolution: params.resolution,
    quality: null,
    background: null,
    references,
    promptChars: 20,
  })

  return {
    live: quote({ preset, binding, ctx, lines }),
    fallback: quote({ preset, binding, ctx }),
  }
}

function requireQuote(result: Quote | null, label: string): Quote {
  if (isNil(result)) {
    throw new Error(`missing quote: ${label}`)
  }

  return result
}

function expectCombination(params: {
  preset: ImagePreset
  aspectRatio: string
  count: number
  references: number
  resolution: string
}): void {
  const { preset, aspectRatio, count, references, resolution } = params
  const label = `${resolution} ${aspectRatio} n=${String(count)} refs=${String(references)}`
  const { live, fallback } = quoteFor(preset, { count, aspectRatio, references, resolution })
  const liveQuote = requireQuote(live, label)
  const fallbackQuote = requireQuote(fallback, label)

  expect(liveQuote.total, label).toBeCloseTo(0.01 * count, 10)
  expect(liveQuote.isApproximate, label).toBe(false)
  expect(liveQuote.reason ?? null, label).toBeNull()
  expect(fallbackQuote.source, label).toBe('fallback')

  expect(
    Math.abs(liveQuote.total - fallbackQuote.total),
    `fallback diff ${label}`,
  ).toBeLessThanOrEqual(fallbackQuote.total * 0.1)
}

describe('Muse Image 2 full pricing matrix', () => {
  it('prices every reachable aspect, count and reference combination', () => {
    const preset = musePreset()

    expect(preset.bindings[0].pricing.billing).toMatchObject({
      kind: 'imagePerImage',
      criteria: {
        usesResolution: false,
        usesQuality: false,
        usesAudio: false,
        usesVideoInput: false,
      },
    })

    const resolutions =
      preset.resolutions?.map((option) => {
        return option.value
      }) ?? []

    for (const resolution of resolutions) {
      expectResolutionMatrix(preset, resolution)
    }
  })
})

function expectResolutionMatrix(preset: ImagePreset, resolution: string): void {
  for (const aspectRatio of preset.aspectRatios) {
    for (let count = 1; count <= preset.maxN; count += 1) {
      for (let references = 0; references <= preset.referenceMax; references += 1) {
        expectCombination({ preset, aspectRatio, count, references, resolution })
      }
    }
  }
}
