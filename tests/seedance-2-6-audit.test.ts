import { beforeEach, describe, expect, it } from 'vitest'

import { getPreset } from '@/core/presets'
import { registerOpenRouterPricing } from '@/server/providers/openrouter/pricing'
import { estimateGeneration } from '@/server/services/estimate-generation'

import { videoDraft } from './helpers/pricing-audit'
import { SEEDANCE_26_ROWS } from './helpers/pricing-audit-cases'
import { stubSnapshotFetch } from './helpers/pricing-snapshot'

registerOpenRouterPricing()

beforeEach(() => {
  stubSnapshotFetch()
})

describe('Seedance 2.6 audit rows', () => {
  it.each(SEEDANCE_26_ROWS)('$name', async (row) => {
    const preset = getPreset('seedance-2.6')
    const estimate = await estimateGeneration(videoDraft({ preset, ...row.draft }))

    expect(estimate.estimatedUsd).toBeCloseTo(row.usd, 6)
    expect(estimate.listUsd).toBeCloseTo(row.listUsd, 6)
    expect(estimate.priceSource).toBe('live')
    expect(estimate.isApproximate).toBe(true)
  })
})
