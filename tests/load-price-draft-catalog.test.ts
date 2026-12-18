import { describe, expect, it, vi } from 'vitest'

import { getPreset } from '@/core/presets'
import type { PriceInput } from '@/core/validation/video'
import { loadPriceDraft } from '@/server/services/estimate-generation'
import type * as ModelCatalogModule from '@/server/services/model-catalog'

const mocks = vi.hoisted(() => {
  return {
    getModelCatalog: vi.fn(async () => {
      throw new Error('catalog unavailable')
    }),
  }
})

vi.mock('@/server/services/model-catalog', async (importOriginal) => {
  const actual = await importOriginal<typeof ModelCatalogModule>()

  return { ...actual, getModelCatalog: mocks.getModelCatalog }
})

function fluxPriceInput(): PriceInput {
  const preset = getPreset('flux-3-1-video')

  return {
    presetId: preset.id,
    tab: 'references',
    audio: true,
    duration: 5,
    aspectRatio: '16:9',
    resolution: '720p',
    quality: 'high',
    frames: { start: null, end: null },
    references: [],
  }
}

describe('loadPriceDraft catalog lookup', () => {
  it('prices a built-in preset without waiting for the model catalog', async () => {
    const draft = await loadPriceDraft(fluxPriceInput())

    expect(draft.preset.id).toBe('flux-3-1-video')
    expect(draft.input.resolution).toBe('720p')
    expect(draft.input.quality).toBe('high')
    expect(mocks.getModelCatalog).not.toHaveBeenCalled()
  })
})
