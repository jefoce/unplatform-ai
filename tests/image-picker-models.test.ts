import { describe, expect, it } from 'vitest'

import type { CatalogEntry } from '@/core/catalog'
import type { PricingInfo } from '@/core/pricing/types'
import { imagePickerModel } from '@/features/generator/model/image-picker-model'
import { imagePickerModels } from '@/features/image-generator/image-picker-models'

import { IMAGE_PRESETS } from '../src/core/presets/image'
import { imagePreset } from './helpers/image-presets'

describe('image picker models', () => {
  it('shows a from-price for every visible preset', () => {
    const visible = IMAGE_PRESETS.filter((preset) => {
      return preset.deprecated !== true
    })

    const models = imagePickerModels()

    expect(models).toHaveLength(visible.length)

    for (const model of models) {
      expect(model.priceText, model.id).toMatch(/^from ≈ \$\d+\.\d+\+$/)
    }
  })

  it('hides deprecated presets but keeps their successor', () => {
    const ids = imagePickerModels().map((model) => {
      return model.id
    })

    expect(ids).not.toContain('gpt-image-2.5-flare')
    expect(ids).not.toContain('gpt-image-2.5-sunburst')
    expect(ids).toContain('gpt-image-2.6-flare')
    expect(ids).toContain('gpt-image-2.6-sunburst')
  })

  it('uses the live rate when the catalog has live lines', () => {
    const preset = imagePreset('seedream-5-0-flash')

    const pricing: PricingInfo = {
      skus: { output_image_base_image: 0.03 },
      listSkus: { output_image_base_image: 0.03 },
      discount: 0,
      source: 'live',
      fetchedAt: '2026-12-18T00:00:00.000Z',
    }

    const entry: CatalogEntry = {
      modelId: preset.bindings[0].modelId,
      presetId: preset.id,
      provider: 'openrouter',
      status: 'available',
      reason: null,
      pricing,
      source: {
        kind: 'openrouter',
        instanceId: 'openrouter',
        badge: null,
        workflowName: null,
        local: false,
      },
    }

    const model = imagePickerModel(preset, entry)

    expect(model.priceText).toBe('from $0.03+')
  })

  it('marks a raw catalog rate approximate without live source', () => {
    const preset = imagePreset('seedream-5-0-flash')
    const model = imagePickerModel(preset, { output_image_base_image: 0.03 })

    expect(model.priceText).toBe('from ≈ $0.03+')
  })

  it('uses the preset fallback approximately when the live table has no rate', () => {
    const preset = imagePreset('seedream-5-0-flash')
    const model = imagePickerModel(preset, {})

    expect(model.priceText).toBe('from ≈ $0.018+')
  })
})
