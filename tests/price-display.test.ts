import { describe, expect, it } from 'vitest'

import { showPrice } from '../src/core/pricing/visibility'
import type { GenerationRecord } from '../src/core/schemas/generation-record'
import type { ToolItemMeta } from '../src/core/schemas/tool-item-meta'
import { costInfo, imageCostInfo } from '../src/features/history/details/details-info'
import { ZERO_IMAGE_COST } from '../src/server/jobs/tool-item-build'
import { record } from './helpers/history'
import { imageItem } from './helpers/image-details-fixture'

const BUILTIN_TOOL: ToolItemMeta = {
  role: 'upscale',
  engine: 'builtin',
  label: 'Upscale 2x',
  inputs: { scale: 2 },
}

const CUSTOM_TOOL: ToolItemMeta = {
  role: 'upscale',
  engine: 'custom',
  label: 'Upscale 2x',
  inputs: { scale: 2 },
}

function videoRecord(cost: Partial<GenerationRecord['cost']>): GenerationRecord {
  const base = record('price-display')

  return { ...base, cost: { ...base.cost, ...cost } }
}

describe('local tool price', () => {
  it('shows Free for a local video run', () => {
    expect(costInfo(videoRecord({ actualUsd: 0, priceSource: 'local' })).text).toBe('Free')
  })

  it('shows Free for a builtin image tool run', () => {
    const item = imageItem({ actualUsd: 0, estimatedUsd: 0, priceSource: 'local' })
    const toolItem = { ...item, source: { ...item.source, cost: { ...ZERO_IMAGE_COST } } }

    expect(imageCostInfo(toolItem).text).toBe('Free')
  })

  it('reads an old unknown builtin tool run as Free', () => {
    const item = imageItem({ actualUsd: 0, estimatedUsd: 0, priceSource: 'unknown' })
    const withTool = { ...item, source: { ...item.source, tool: BUILTIN_TOOL } }

    expect(imageCostInfo(withTool).text).toBe('Free')
  })

  it('shows Unknown for a custom tool run with no reported price', () => {
    const item = imageItem({ actualUsd: null, estimatedUsd: 0, priceSource: 'unknown' })
    const withTool = { ...item, source: { ...item.source, tool: CUSTOM_TOOL } }

    expect(imageCostInfo(withTool).text).toBe('Unknown')
  })
})

describe('sub-cent estimate', () => {
  it('keeps three significant decimals on an active estimate', () => {
    const base = record('price-display')

    const pending = {
      ...base,
      status: 'pending' as const,
      cost: { ...base.cost, actualUsd: null, estimatedUsd: 0.008 },
    }

    expect(costInfo(pending).text).toBe('\u2248 $0.008')
  })

  it('keeps an unknown active estimate as Unknown, never zero', () => {
    const base = record('price-display')

    const pending = {
      ...base,
      status: 'pending' as const,
      cost: { ...base.cost, actualUsd: null, estimatedUsd: null, priceSource: 'unknown' as const },
    }

    expect(costInfo(pending).text).toBe('Unknown')
  })
})

describe('unknown price visibility', () => {
  it('hides a null price for a local model and keeps it visible for an API model', () => {
    expect(showPrice({ local: true }, null)).toBe(false)
    expect(showPrice({ local: false }, null)).toBe(true)
  })
})
