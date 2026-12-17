import { isNil } from 'lodash-es'
import { describe, expect, it } from 'vitest'

import { type ImageCostUsage, ImageRecordSchema } from '@/core/schemas/image-record'
import type { CallOutcome } from '@/server/jobs/image-calls'
import { costFor } from '@/server/jobs/image-output-helpers'

import { imageItem } from './helpers/image-details-fixture'

function outcome(usage: ImageCostUsage): CallOutcome {
  return {
    start: 0,
    count: 1,
    items: [],
    costUsd: usage.reportedCostUsd ?? 0,
    usage,
    error: null,
    isUncertain: false,
  }
}

describe('image cost usage', () => {
  it('sums the reported usage across calls and keeps the generation id', () => {
    const record = imageItem().source

    const cost = costFor(record, [
      outcome({
        generationId: 'gen-1',
        inputTextTokens: 66,
        inputImageTokens: 4095,
        outputImageTokens: 408,
        reasoningTokens: null,
        reportedCostUsd: 0.045725,
      }),
      outcome({
        generationId: null,
        inputTextTokens: null,
        inputImageTokens: null,
        outputImageTokens: null,
        reasoningTokens: 12,
        reportedCostUsd: 0.001,
      }),
    ])

    expect(cost.usage?.generationId).toBe('gen-1')
    expect(cost.usage?.inputTextTokens).toBe(66)
    expect(cost.usage?.inputImageTokens).toBe(4095)
    expect(cost.usage?.outputImageTokens).toBe(408)
    expect(cost.usage?.reasoningTokens).toBe(12)
    expect(cost.usage?.reportedCostUsd).toBeCloseTo(0.046725)
  })

  it('leaves usage unset when no call reports it', () => {
    const record = imageItem().source

    const cost = costFor(record, [
      { start: 0, count: 1, items: [], costUsd: 0.1, error: null, isUncertain: false },
    ])

    expect(isNil(cost.usage)).toBe(true)
  })

  it('parses a record that predates the usage field', () => {
    const record = imageItem().source
    const cost = { ...record.cost }

    delete cost.usage

    const parsed = ImageRecordSchema.parse({ ...record, cost })

    expect(isNil(parsed.cost.usage)).toBe(true)
  })
})
