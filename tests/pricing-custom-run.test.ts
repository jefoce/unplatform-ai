import { describe, expect, it } from 'vitest'

import type { ImagePreset } from '../src/core/presets/image/types'
import type { CustomEndpoint } from '../src/core/schemas/custom-endpoint'
import { resolveCustomRunPrice } from '../src/server/providers/custom/pricing'
import { imagePreset } from './helpers/image-presets'

describe('custom run price', () => {
  const base = imagePreset('flux-3-image-klein')

  const unpriced: ImagePreset = {
    ...base,
    bindings: [{ ...base.bindings[0], pricing: { formula: 'perRun', skuRules: [], fallback: {} } }],
  }

  const endpoint: CustomEndpoint = {
    id: 'ep1',
    label: 'Studio PC',
    badge: 'CU3',
    baseUrl: 'http://127.0.0.1:8188',
    enabled: true,
    pricing: { mode: 'model', usd: 0 },
    instanceId: null,
    lastHealth: null,
  }

  it('returns null when the model has no run price', () => {
    expect(resolveCustomRunPrice({ endpoint, preset: unpriced, duration: 1 })).toBeNull()
  })

  it('returns zero only when the endpoint is explicitly free', () => {
    const free = { ...endpoint, pricing: { mode: 'free' as const, usd: 0 } }

    expect(resolveCustomRunPrice({ endpoint: free, preset: unpriced, duration: 1 })).toBe(0)
  })

  it('keeps the model price when the model has one', () => {
    const priced: ImagePreset = {
      ...base,
      bindings: [
        {
          ...base.bindings[0],
          pricing: { formula: 'perRun', skuRules: [], fallback: { per_run: 0.008 } },
        },
      ],
    }

    const price = resolveCustomRunPrice({ endpoint, preset: priced, duration: 1 })

    expect(price).toBe(0.008)
  })
})
