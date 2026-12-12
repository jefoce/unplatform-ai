import { describe, expect, it } from 'vitest'

import { ToolRecordSchema } from '@/core/schemas/tool-record'

const LEGACY_MASK = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJ'

const NOW = '2026-01-01T00:00:00.000Z'

function record(inputs: unknown): unknown {
  return {
    id: '3f2504e0-4f89-41d3-9a0c-0305e82c3400',
    createdAt: NOW,
    updatedAt: NOW,
    role: 'clean_up',
    engine: 'builtin',
    source: { uploadId: 'upload-1' },
    inputs,
    status: 'completed',
    cost: { currency: 'USD', estimatedUsd: 0, actualUsd: null, priceSource: 'unknown' },
    outputs: [],
  }
}

describe('tool record schema', () => {
  it('parses a stored clean up record with the legacy mask data URL', () => {
    const parsed = ToolRecordSchema.parse(record({ engine: 'fast', mask: LEGACY_MASK }))

    expect(parsed.inputs).toMatchObject({ engine: 'fast', mask: LEGACY_MASK })
  })

  it('still rejects a clean up record without any mask', () => {
    expect(ToolRecordSchema.safeParse(record({ engine: 'fast' })).success).toBe(false)
  })
})
