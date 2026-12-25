import { describe, expect, it } from 'vitest'

import { getPreset } from '../src/core/presets'
import { primaryBinding } from '../src/core/presets/common/bindings'
import { parseVideoPricingSkus } from '../src/core/pricing/lines'
import { quoteVideoWithFallback } from '../src/core/pricing/quote-fallback'
import { videoQuoteContext } from '../src/core/pricing/video-context'
import type { UploadItem } from '../src/core/schemas/upload-item'
import { editInputFor, editPricing } from '../src/core/video-edit/edit-input'
import { buildRequestBody } from '../src/server/providers/openrouter/body'
import { draftPriceData } from '../src/server/services/draft-price'
import catalog from './fixtures/openrouter/video-edit-models.json'
import { editClip, editImage, editInput } from './helpers/video-edit'

const URL = 'https://example.test/clip.mp4'

const CLIP_PART = { type: 'video_url', video_url: { url: URL } }

function bodyOf(presetId: string, references: string[] = []): unknown {
  const preset = getPreset(presetId)
  const uploads = { clip: editClip({ durationSec: 8.4 }), one: editImage('one') }
  const input = editInputFor({ input: editInput(presetId, { references }), uploads, preset })

  return buildRequestBody({
    input,
    preset,
    media: {
      clip: { id: 'clip', kind: 'video', url: URL },
      one: { id: 'one', kind: 'image', url: 'data:image/png;base64,ONE' },
    },
  })
}

describe('edit request body', () => {
  // Exact on purpose. A field a model does not take is an error at the provider.
  it.each([
    ['flux-video-edit', { model: 'black-forest-labs/flux-video-edit', task: 'edit' }],
    ['muse-video-2', { model: 'meta/muse-video-2', task: 'edit' }],
    ['aleph-2', { model: 'runway/aleph-2' }],
    ['happywan', { model: 'alibaba/happywan', task: 'edit', resolution: '720p', seed: 7 }],
    [
      'gemini-omni-1.2-flash',
      {
        model: 'google/gemini-omni-1.2-flash',
        task: 'edit',
        duration: 8,
        resolution: '720p',
        seed: 7,
      },
    ],
  ])('sends only what %s takes', (presetId, options) => {
    expect(bodyOf(presetId)).toEqual({
      ...options,
      prompt: 'Make it night',
      input_references: [CLIP_PART],
    })
  })

  it('puts the clip before the reference images', () => {
    expect(bodyOf('happywan', ['one'])).toMatchObject({
      input_references: [
        CLIP_PART,
        { type: 'image_url', image_url: { url: 'data:image/png;base64,ONE' } },
      ],
    })
  })
})

interface PriceParams {
  presetId: string
  clip: Partial<UploadItem>
  resolution?: string
  isLive: boolean
}

function priceOf(params: PriceParams): number | undefined {
  const { presetId, clip, resolution = '720p', isLive } = params
  const preset = getPreset(presetId)
  const binding = primaryBinding(preset)
  const uploads = { clip: editClip(clip) }
  const input = editInputFor({ input: editInput(presetId, { resolution }), uploads, preset })
  const { edit } = preset

  if (edit === undefined) {
    throw new Error(`${presetId} has no edit block`)
  }

  const live = catalog.data.find((model) => {
    return model.id === binding.modelId
  })

  const lines = isLive ? parseVideoPricingSkus(live?.pricing_skus ?? {}).lines : undefined

  return quoteVideoWithFallback({
    preset,
    binding: { ...binding, pricing: editPricing(binding.pricing, edit) },
    ctx: videoQuoteContext({ preset, input: draftPriceData({ preset, input, uploads }).price }),
    lines,
  }).quote?.total
}

describe.each([true, false])('edit price, live rates %s', (isLive) => {
  it.each([
    ['flux-video-edit', 0.3],
    ['gemini-omni-1.2-flash', 0.69504],
    ['muse-video-2', 1.6],
    ['happywan', 2],
    ['aleph-2', 2.8],
  ])('prices 10 s with %s', (presetId, usd) => {
    expect(priceOf({ presetId, clip: { durationSec: 10 }, isLive })).toBeCloseTo(usd, 5)
  })

  it('charges the minimum for a very short clip', () => {
    expect(priceOf({ presetId: 'aleph-2', clip: { durationSec: 1 }, isLive })).toBeCloseTo(0.56, 5)
  })

  it('has no 5 s floor and rounds each side up where the model does', () => {
    const base = { presetId: 'happywan', resolution: '480p', isLive }

    expect(priceOf({ ...base, clip: { durationSec: 3 } })).toBeCloseTo(0.3, 5)
    expect(priceOf({ ...base, clip: { durationSec: 5.01 } })).toBeCloseTo(0.6, 5)
  })
})
