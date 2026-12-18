import { isNil } from 'lodash-es'
import { describe, expect, it } from 'vitest'

import { IMAGE_PRESETS } from '../src/core/presets/image'
import LIVE_PRICES from './fixtures/image-live-prices.json'

/**
 * Recorded by the catalog-drift job. Each key is the highest endpoint rate for
 * that billable/variant/unit, so a preset fallback can be checked exactly.
 */
const FIXTURE: Record<string, Record<string, number>> = LIVE_PRICES

function liveFor(modelId: string): Record<string, number> {
  const live = FIXTURE[modelId]

  if (isNil(live)) {
    throw new Error(`no live price fixture for ${modelId}`)
  }

  return live
}

const FALLBACK_ONLY_INPUT_KEYS = new Set(['input_image_base_token', 'input_text_base_token'])

/** Exact comparison so a one-unit price edit cannot hide inside a tolerance. */
function assertRates(
  presetId: string,
  fallback: Record<string, number>,
  live: Record<string, number>,
): void {
  for (const [key, rate] of Object.entries(fallback)) {
    const liveRate = live[key]

    if (isNil(liveRate)) {
      expect(FALLBACK_ONLY_INPUT_KEYS.has(key), `${presetId} ${key} missing live`).toBe(true)

      continue
    }

    expect(rate, `${presetId} ${key}`).toBe(liveRate)
  }
}

describe('image live prices', () => {
  for (const preset of IMAGE_PRESETS) {
    it(`matches the recorded fixture for ${preset.id}`, () => {
      const live = liveFor(preset.bindings[0].modelId)
      const fallback = preset.bindings[0].pricing.fallback

      assertRates(preset.id, fallback, live)

      for (const [key, rate] of Object.entries(live)) {
        if (rate === 0) {
          continue
        }

        expect(fallback[key], `${preset.id} ${key} missing fallback`).toBeDefined()
      }
    })
  }

  it('rejects a fallback rate that differs from the fixture', () => {
    const preset = IMAGE_PRESETS[0]
    const live = liveFor(preset.bindings[0].modelId)
    const [key, rate] = Object.entries(live)[0] ?? []
    const wrong = { ...preset.bindings[0].pricing.fallback, [key ?? 'rate']: (rate ?? 0) + 1e-6 }

    expect(() => {
      assertRates(preset.id, wrong, live)
    }).toThrow()
  })

  it('keeps fallback input rates where the endpoint lists none', () => {
    const live = liveFor('google/gemini-nano-banana-2.1')

    const preset = IMAGE_PRESETS.find((entry) => {
      return entry.id === 'gemini-nano-banana-2.1'
    })

    const fallback = preset?.bindings[0].pricing.fallback

    expect(live.input_image_base_token).toBeUndefined()
    expect(live.input_text_base_token).toBeUndefined()
    expect(fallback?.input_image_base_token).toBe(0.000002)
    expect(fallback?.input_text_base_token).toBe(0.000001)
  })

  it('keeps the snapshot endpoint rate for gemini-3.1-flash-image', () => {
    const live = liveFor('google/gemini-3.1-flash-image')

    expect(live.output_image_base_token).toBe(0.00006)
  })

  it('maps high_resolution to 2K only on the Seedream Pro models', () => {
    for (const preset of IMAGE_PRESETS) {
      const hasHighResolution =
        'output_image_high_resolution_image' in preset.bindings[0].pricing.fallback

      expect(hasHighResolution, preset.id).toBe(
        preset.id === 'seedream-5-0-pro' || preset.id === 'seedream-5-5',
      )
    }
  })
})
