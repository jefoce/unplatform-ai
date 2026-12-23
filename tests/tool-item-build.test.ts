import { describe, expect, it } from 'vitest'

import { newToolPriceSource, priceSourceForTool } from '../src/core/pricing/source'
import type { ImageRecord } from '../src/core/schemas/image-record'
import type { ToolRecord } from '../src/core/schemas/tool-record'
import {
  toolItemMeta,
  ZERO_GENERATION_COST,
  ZERO_IMAGE_COST,
} from '../src/server/jobs/tool-item-build'

describe('local tool cost', () => {
  it('records both zero cost shapes as local and free', () => {
    expect(ZERO_IMAGE_COST.priceSource).toBe('local')
    expect(ZERO_IMAGE_COST.actualUsd).toBe(0)
    expect(ZERO_GENERATION_COST.priceSource).toBe('local')
    expect(ZERO_GENERATION_COST.actualUsd).toBe(0)
  })

  it('reads an old builtin unknown record as local', () => {
    expect(priceSourceForTool('builtin', 'unknown')).toBe('local')
  })

  it('keeps a custom source', () => {
    expect(priceSourceForTool('custom', 'fallback')).toBe('fallback')
    expect(priceSourceForTool('custom', 'unknown')).toBe('unknown')
  })
})

describe('new tool price source', () => {
  it('marks a builtin engine local', () => {
    expect(newToolPriceSource('builtin', null)).toBe('local')
  })

  it('marks a priced custom engine fallback', () => {
    expect(newToolPriceSource('custom', 2.5)).toBe('fallback')
  })

  it('marks an unpriced custom engine unknown', () => {
    expect(newToolPriceSource('custom', null)).toBe('unknown')
  })
})

const RAW_ID = '0525d557-19ba-447e-952b-4deb9312b478'

function toolRecord(): ToolRecord {
  const now = new Date().toISOString()

  return {
    id: 'tool-run',
    createdAt: now,
    updatedAt: now,
    role: 'restore',
    engine: 'builtin',
    source: { recordKind: 'image', recordId: RAW_ID, outputId: 'output-one' },
    fromVersionId: null,
    inputs: { kind: 'colorize' },
    origin: { kind: 'tool', tool: 'restore', options: {} },
    destination: 'new-item',
    outputs: [],
    status: 'completed',
    cost: { currency: 'USD', estimatedUsd: 0, actualUsd: 0, priceSource: 'mock' },
  }
}

function sourceRecord(overrides: Partial<ImageRecord> = {}): ImageRecord {
  return {
    id: RAW_ID,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    status: 'completed',
    provider: 'openrouter',
    preset: { id: 'qwen', title: 'Qwen 2.1 Head Swap', slug: 'qwen' },
    presetSnapshot: { id: 'qwen', title: RAW_ID, family: 'qwen' },
    source: {
      kind: 'custom',
      instanceId: 'endpoint',
      badge: null,
      presetTitle: RAW_ID,
      workflowName: 'qwen-2-1-upai',
      endpointLabel: 'NVIDIA',
      local: true,
    },
    input: {
      presetId: 'qwen',
      prompt: 'A black and white photo of a person',
      count: 1,
      aspectRatio: '1:1',
      resolution: null,
      quality: null,
      background: null,
      references: [],
      seed: null,
    },
    outputs: [],
    seedUsed: null,
    cost: {
      pricingVersion: 0,
      currency: 'USD',
      unit: 'image',
      estimatedUsd: 0,
      actualUsd: 0,
      priceSource: 'mock',
      billed: true,
    },
    ...overrides,
  }
}

describe('tool source label data', () => {
  it('keeps the history title and the selected source version', () => {
    const meta = toolItemMeta({
      record: toolRecord(),
      source: sourceRecord(),
      upload: undefined,
      sourceVersionNumber: 3,
    })

    // The record snapshot points at the old raw id. The card shows the preset title.
    expect(meta.sourceTitle).toBe('Qwen 2.1 Head Swap')
    expect(meta.sourceVersionNumber).toBe(3)
  })

  it('falls back to the prompt when the title is a raw id', () => {
    const meta = toolItemMeta({
      record: toolRecord(),
      source: sourceRecord({
        preset: { id: 'qwen', title: RAW_ID, slug: 'qwen' },
      }),
      upload: undefined,
      sourceVersionNumber: 1,
    })

    expect(meta.sourceTitle).toBe('A black and white photo of a person')
  })
})
