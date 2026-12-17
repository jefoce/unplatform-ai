import { isNil } from 'lodash-es'
import { describe, expect, it } from 'vitest'

import { CATALOG_UNREACHABLE_REASON } from '@/core/catalog'
import { UpaiModelListSchema } from '@/core/protocol/upai'
import { CustomEndpointSchema } from '@/core/schemas/custom-endpoint'
import { generationModels } from '@/core/tools/generation-models'
import { toolKindForRole } from '@/core/tools/tool-catalog'
import { isToolModel } from '@/core/tools/tool-types'
import { isSourceUnavailable } from '@/features/tools/tool-sources'
import { CUSTOM_MOCK_STALE_REASON } from '@/server/providers/mock/custom-model-shapes'
import pack from '@/server/providers/mock/models-core-tools-pack.json'
import { derivedToolEntries } from '@/server/services/custom-tool-availability'
import { catalogFromModels } from '@/server/services/model-catalog-custom-entries'

import qwen from './fixtures/custom/qwen-image-models.json'

const ENDPOINT = CustomEndpointSchema.parse({
  id: 'cu1',
  label: 'CU1',
  badge: 'CU1',
  baseUrl: 'http://127.0.0.1:8188',
})

const MODELS = UpaiModelListSchema.parse(pack).data

const VIDEO = MODELS.filter((model) => {
  return model.kind === 'video'
})

const IMAGE = MODELS.filter((model) => {
  return model.kind === 'image'
})

const EXPECTED_ROLES = [
  { id: 'core-upscale-image-7b', role: 'upscale', kind: 'image' },
  { id: 'core-upscale-image-3b', role: 'upscale', kind: 'image' },
  { id: 'core-upscale-video', role: 'upscale_video', kind: 'video' },
  { id: 'core-restore', role: 'restore', kind: 'image' },
  { id: 'core-remove-background', role: 'remove_background', kind: 'image' },
  { id: 'core-interpolate', role: 'smooth_motion', kind: 'video' },
]

function rolesFor(features: readonly string[]) {
  const entries = derivedToolEntries({
    endpointId: ENDPOINT.id,
    features,
    models: MODELS,
    reason: null,
  })

  return entries.map((entry) => {
    return { id: entry.modelId, role: entry.role, kind: entry.kind }
  })
}

describe('tool role models', () => {
  it('keeps the six pack tool models out of the generation presets', () => {
    const catalog = catalogFromModels({
      endpoint: ENDPOINT,
      video: VIDEO,
      image: IMAGE,
      isUnreachable: false,
    })

    expect(catalog.presets).toEqual([])
    expect(catalog.entries).toEqual([])
  })

  it('derives every tool model exactly once as a tool engine', () => {
    const entries = rolesFor([])

    for (const expected of EXPECTED_ROLES) {
      const matches = entries.filter((entry) => {
        return entry.id === expected.id
      })

      expect(matches).toHaveLength(1)
    }
  })

  it('drops tool models from a generation model list', () => {
    expect(generationModels(MODELS)).toEqual([])
  })

  it('hides a tool role that no app tool owns', () => {
    const [base] = MODELS

    if (isNil(base)) {
      throw new Error('The pack has no model')
    }

    const segment = { ...base, role: 'segment' }

    expect(isToolModel(segment)).toBe(true)
    expect(toolKindForRole('segment')).toBeNull()
  })

  it('reads a tool role whatever tools version the endpoint advertises', () => {
    expect(rolesFor([])).toEqual(EXPECTED_ROLES)
    expect(rolesFor(['tools.v2'])).toEqual(EXPECTED_ROLES)
  })

  it('flags the six pack models as tool models and a Qwen model as not', () => {
    for (const model of MODELS) {
      expect(isToolModel(model)).toBe(true)
    }

    const [generation] = UpaiModelListSchema.parse(qwen).data

    if (isNil(generation)) {
      throw new Error('The Qwen fixture has no model')
    }

    expect(isToolModel(generation)).toBe(false)
  })

  it('disables the unreachable engines and leaves reachable ones enabled', () => {
    const down = derivedToolEntries({
      endpointId: ENDPOINT.id,
      features: [],
      models: MODELS,
      reason: CATALOG_UNREACHABLE_REASON,
    })

    const up = derivedToolEntries({
      endpointId: ENDPOINT.id,
      features: [],
      models: MODELS,
      reason: null,
    })

    expect(
      down.every((entry) => {
        return isSourceUnavailable(entry)
      }),
    ).toBe(true)

    expect(
      up.some((entry) => {
        return isSourceUnavailable(entry)
      }),
    ).toBe(false)
  })
})

describe('tool engine state', () => {
  it('marks every derived engine as unreachable when the endpoint is down', () => {
    const entries = derivedToolEntries({
      endpointId: ENDPOINT.id,
      features: [],
      models: MODELS,
      reason: CATALOG_UNREACHABLE_REASON,
    })

    expect(entries).toHaveLength(EXPECTED_ROLES.length)

    expect(
      entries.every((entry) => {
        return entry.reason === CATALOG_UNREACHABLE_REASON
      }),
    ).toBe(true)
  })

  it('keeps a stale tool workflow in the engine list with its status', () => {
    const interpolate = VIDEO.find((model) => {
      return model.role === 'interpolate'
    })

    if (isNil(interpolate)) {
      throw new Error('The pack has no interpolate model')
    }

    const stale = { ...interpolate, status: 'stale', status_reason: CUSTOM_MOCK_STALE_REASON }

    const entries = derivedToolEntries({
      endpointId: ENDPOINT.id,
      features: [],
      models: [stale],
      reason: null,
    })

    expect(entries).toHaveLength(1)
    expect(entries[0]?.role).toBe('smooth_motion')
    expect(entries[0]?.reason).toBe(CUSTOM_MOCK_STALE_REASON)
  })

  it('carries the endpoint badge on each custom engine', () => {
    const entries = derivedToolEntries({
      endpointId: ENDPOINT.id,
      badge: 'NVDA',
      features: [],
      models: MODELS,
      reason: null,
    })

    expect(
      entries.every((entry) => {
        return entry.badge === 'NVDA'
      }),
    ).toBe(true)
  })
})
