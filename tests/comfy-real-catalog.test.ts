import { describe, expect, it } from 'vitest'

import { CATALOG_STALE_REASON, catalogEntryBlocker, catalogEntryReason } from '@/core/catalog'
import { canTakeMask, maskTransportForPreset } from '@/core/mask/images'
import { mapCustomModel } from '@/core/presets/custom/from-capabilities'
import { UpaiHealthSchema, UpaiModelListSchema } from '@/core/protocol/upai'
import { CustomEndpointSchema } from '@/core/schemas/custom-endpoint'
import { isToolModel } from '@/core/tools/tool-types'
import { customToolEntries, derivedToolEntries } from '@/server/services/custom-tool-availability'
import { recordHealthOk } from '@/server/services/endpoint-health'
import { catalogFromModels } from '@/server/services/model-catalog-custom-entries'

import healthFixture from './fixtures/custom/comfy-health.json'
import imageFixture from './fixtures/custom/comfy-images-models.json'
import videoFixture from './fixtures/custom/comfy-videos-models.json'

const HEALTH = UpaiHealthSchema.parse(healthFixture)
const IMAGES = UpaiModelListSchema.parse(imageFixture).data
const VIDEOS = UpaiModelListSchema.parse(videoFixture).data
const FEATURES = HEALTH.features ?? []

const ENDPOINT = CustomEndpointSchema.parse({
  id: 'endpoint-1',
  label: 'Studio PC',
  badge: 'CU1',
  baseUrl: 'http://127.0.0.1:8188',
})

function staleModels() {
  return [...IMAGES, ...VIDEOS].filter((model) => {
    return model.status === 'stale'
  })
}

describe('the real ComfyUI catalog', () => {
  it('serves every tool workflow as a stale generate model', () => {
    expect(HEALTH.implementation_version).toBe('0.2.0')
    expect(FEATURES).toEqual(expect.arrayContaining(['masks.v2', 'tools.v2', 'mask_tools.v1']))

    const stale = staleModels()

    expect(stale).toHaveLength(13)

    expect(
      stale.every((model) => {
        return model.role === 'generate'
      }),
    ).toBe(true)

    expect(
      stale.every((model) => {
        return model.updated_at.startsWith('2026-12-08')
      }),
    ).toBe(true)

    expect([...IMAGES, ...VIDEOS].filter(isToolModel)).toEqual([])
  })

  it('keeps the tool workflows out of the engine menus', () => {
    const derived = derivedToolEntries({
      endpointId: ENDPOINT.id,
      badge: ENDPOINT.badge,
      features: FEATURES,
      models: [...IMAGES, ...VIDEOS],
      reason: null,
    })

    expect(derived).toEqual([])

    expect(
      customToolEntries({
        endpointId: ENDPOINT.id,
        badge: ENDPOINT.badge,
        features: FEATURES,
        models: [],
      }),
    ).toEqual([])
  })

  it('leaves the mask model without a native mask until the pack declares one', () => {
    const maskArea = IMAGES.find((model) => {
      return model.id === 'qwen-2-1-upai.qwen-2-1-mask-areas'
    })

    if (maskArea === undefined) {
      throw new Error('The fixture has no mask-areas model')
    }

    expect(maskArea.capabilities.masks).toBeUndefined()

    const { preset } = mapCustomModel({ endpoint: ENDPOINT, model: maskArea })

    if (preset === null || !('qualities' in preset)) {
      throw new Error('The mask-areas model maps to no image preset')
    }

    expect(canTakeMask(preset)).toBe(false)
    expect(maskTransportForPreset(preset, 0)).toBe('guide')
  })

  it('parses a stale export into the fix hint and keeps it runnable', () => {
    recordHealthOk(ENDPOINT.id)

    const { entries } = catalogFromModels({
      endpoint: ENDPOINT,
      video: VIDEOS,
      image: IMAGES,
      isUnreachable: false,
    })

    const staleEntry = entries.find((entry) => {
      return entry.reason === CATALOG_STALE_REASON
    })

    if (staleEntry === undefined) {
      throw new Error('The catalog has no stale entry')
    }

    expect(staleEntry.status).toBe('available')
    expect(catalogEntryReason(staleEntry)).toBe(CATALOG_STALE_REASON)
    expect(catalogEntryBlocker(staleEntry)).toBeNull()
  })
})
