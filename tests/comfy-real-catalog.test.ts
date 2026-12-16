import { describe, expect, it } from 'vitest'

import { CATALOG_STALE_REASON, catalogEntryBlocker, catalogEntryReason } from '@/core/catalog'
import { canTakeMask, maskTransportForPreset } from '@/core/mask/images'
import { mapCustomModel } from '@/core/presets/custom/from-capabilities'
import { UpaiHealthSchema, UpaiModelListSchema } from '@/core/protocol/upai'
import { CustomEndpointSchema } from '@/core/schemas/custom-endpoint'
import { isToolModel } from '@/core/tools/tool-types'
import { customToolEntries, derivedToolEntries } from '@/server/services/custom-tool-availability'
import { recordHealthOk } from '@/server/services/endpoint-health'
import { lastHealthOf } from '@/server/services/endpoint-test-mock'
import { testSucceeded } from '@/server/services/endpoint-test-result'
import { catalogFromModels } from '@/server/services/model-catalog-custom-entries'

import currentHealthFixture from './fixtures/custom/comfy-current-health.json'
import currentImagesFixture from './fixtures/custom/comfy-current-images-models.json'
import currentToolsFixture from './fixtures/custom/comfy-current-tools-models.json'
import currentVideosFixture from './fixtures/custom/comfy-current-videos-models.json'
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

describe('the current empty ComfyUI catalog', () => {
  it('keeps the current health warning and empty lists as they are', () => {
    const currentHealth = UpaiHealthSchema.parse(currentHealthFixture)
    const images = UpaiModelListSchema.parse(currentImagesFixture).data
    const videos = UpaiModelListSchema.parse(currentVideosFixture).data
    const tools = UpaiModelListSchema.parse(currentToolsFixture).data

    expect(currentHealth.server_version).toBe('0.39.2')
    expect(currentHealth.instance_id).toBe('68a2f891-89db-4162-8292-b50bbe9863d1')

    expect(currentHealth.feature_warnings).toEqual([
      'running ComfyUI 0.39.2, supported 0.43.0 or newer',
    ])

    expect([...images, ...videos, ...tools]).toEqual([])

    const lastHealth = lastHealthOf(currentHealth, '2026-12-14T19:07:00.000Z')

    expect(lastHealth.featureWarnings).toEqual(currentHealth.feature_warnings)

    const result = testSucceeded({
      endpointId: ENDPOINT.id,
      baseUrl: ENDPOINT.baseUrl,
      health: currentHealth,
      video: [],
      image: [],
      skipped: [],
      lastHealth,
      isInstanceReset: false,
    })

    expect(result.videoCount).toBe(0)
    expect(result.imageCount).toBe(0)
    expect(result.warnings).toEqual(currentHealth.feature_warnings)
  })
})
