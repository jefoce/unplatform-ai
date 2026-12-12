import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'

import { isNil } from 'lodash-es'
import { describe, expect, it } from 'vitest'
import { z } from 'zod'

import { VIDEO_PRESETS } from '../src/core/presets'
import { primaryBinding } from '../src/core/presets/common/bindings'
import type { VideoPreset } from '../src/core/presets/video/types'
import { skuKey } from '../src/core/pricing/sku'

const DIR =
  process.env.SAVED_CATALOG_DIR ?? path.join(process.cwd(), 'tests/fixtures/openrouter/catalog')

const VIDEO_FILE = path.join(DIR, 'videos-models.json')

const SavedModelSchema = z
  .object({
    id: z.string(),
    supported_durations: z.array(z.number()).nullish(),
    supported_resolutions: z.array(z.string()).nullish(),
    supported_aspect_ratios: z.array(z.string()).nullish(),
    supported_frame_images: z.array(z.string()).nullish(),
    supported_reference_images: z.number().nullish(),
    pricing_skus: z.record(z.string(), z.number()).nullish(),
  })
  .loose()

const SavedCatalogSchema = z.object({ data: z.array(SavedModelSchema) }).loose()

type SavedModel = z.infer<typeof SavedModelSchema>

function hasSavedCatalog(): boolean {
  if (existsSync(VIDEO_FILE)) {
    return true
  }

  process.stderr.write(`[catalog-saved] skipped: no saved catalog at ${VIDEO_FILE}\n`)

  return false
}

interface ExpectInParams {
  presetId: string
  field: string
  values: readonly (string | number)[]
  supported: readonly (string | number)[] | null | undefined
}

function expectIn(params: ExpectInParams): void {
  const { presetId, field, values, supported } = params

  for (const value of values) {
    expect(supported ?? [], `${presetId} ${field} ${value}`).toContain(value)
  }
}

function compareCapabilities(preset: VideoPreset, model: SavedModel): void {
  expectIn({
    presetId: preset.id,
    field: 'duration.options',
    values: preset.duration.options ?? [],
    supported: model.supported_durations,
  })

  expectIn({
    presetId: preset.id,
    field: 'duration.min',
    values: [preset.duration.min],
    supported: model.supported_durations,
  })

  expectIn({
    presetId: preset.id,
    field: 'duration.max',
    values: [preset.duration.max],
    supported: model.supported_durations,
  })

  expectIn({
    presetId: preset.id,
    field: 'resolutions',
    values: preset.resolutions,
    supported: model.supported_resolutions,
  })

  expectIn({
    presetId: preset.id,
    field: 'aspectRatios',
    values: preset.aspectRatios,
    supported: model.supported_aspect_ratios,
  })
}

function compareFrames(preset: VideoPreset, model: SavedModel): void {
  if (isNil(model.supported_frame_images)) {
    return
  }

  expect(model.supported_frame_images.includes('first_frame'), `${preset.id} frames.start`).toBe(
    preset.frames.start,
  )

  expect(model.supported_frame_images.includes('last_frame'), `${preset.id} frames.end`).toBe(
    preset.frames.end,
  )
}

function compareSkus(preset: VideoPreset, model: SavedModel): void {
  if (isNil(model.pricing_skus)) {
    return
  }

  const pricing = primaryBinding(preset).pricing

  for (const resolution of preset.resolutions) {
    for (const hasAudio of [true, false]) {
      for (const hasVideoInput of [true, false]) {
        const key = skuKey(pricing, { resolution, audio: hasAudio, hasVideoInput })

        expect(key, `${preset.id} pricing_skus key`).not.toBe('')

        expect(Object.hasOwn(model.pricing_skus, key), `${preset.id} pricing_skus.${key}`).toBe(
          true,
        )
      }
    }
  }
}

/**
 * Compare one preset to its saved catalog row and name the field that drifted.
 */
export function compareVideoPreset(preset: VideoPreset, model: SavedModel): void {
  expect(model.id, `${preset.id} modelId`).toBe(primaryBinding(preset).modelId)
  compareCapabilities(preset, model)
  compareFrames(preset, model)

  if (!isNil(model.supported_reference_images)) {
    expect(
      model.supported_reference_images,
      `${preset.id} references.image`,
    ).toBeGreaterThanOrEqual(preset.references.image)
  }

  compareSkus(preset, model)
}

describe('saved OpenRouter catalog', () => {
  it('matches every video preset to the saved capabilities and SKU keys', (context) => {
    if (!hasSavedCatalog()) {
      context.skip()

      return
    }

    const parsed = SavedCatalogSchema.safeParse(JSON.parse(readFileSync(VIDEO_FILE, 'utf8')))

    expect(parsed.success, 'videos-models.json is not an OpenRouter catalog').toBe(true)

    if (!parsed.success) {
      return
    }

    const models = new Map(
      parsed.data.data.map((model) => {
        return [model.id, model]
      }),
    )

    for (const preset of VIDEO_PRESETS) {
      const binding = primaryBinding(preset)

      if (binding.provider !== 'openrouter') {
        continue
      }

      const model = models.get(binding.modelId)

      expect(model, `${preset.id} modelId ${binding.modelId} is missing`).toBeDefined()

      if (!isNil(model)) {
        compareVideoPreset(preset, model)
      }
    }
  })
})

describe('saved catalog comparison', () => {
  it('names the drifted field', () => {
    const preset = VIDEO_PRESETS.find((item) => {
      return item.id === 'flux-3-1-video'
    })

    if (isNil(preset)) {
      throw new Error('flux-3-1-video preset is missing')
    }

    const model: SavedModel = {
      id: primaryBinding(preset).modelId,
      supported_durations: [5, 10, 15, 20],
      supported_resolutions: ['720p'],
      supported_aspect_ratios: [...preset.aspectRatios],
      supported_frame_images: ['first_frame', 'last_frame'],
      supported_reference_images: 8,
      pricing_skus: null,
    }

    expect(() => {
      compareVideoPreset(preset, model)
    }).toThrow(/resolutions/)
  })
})
