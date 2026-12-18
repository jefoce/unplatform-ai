// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'

import { type ImageRecord, isImageActive } from '@/core/schemas/image-record'
import { buildJobEntries } from '@/features/history/list/jobs-model'
import { jobImageRecords } from '@/features/history/list/use-jobs'

function image(id: string, overrides: Partial<ImageRecord> = {}): ImageRecord {
  return {
    id,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    status: 'submitting',
    provider: 'openrouter',
    preset: { id: 'gpt-image-2.6-sunburst', title: 'Sunburst', slug: 'sunburst' },
    input: {
      presetId: 'gpt-image-2.6-sunburst',
      prompt: 'a cat',
      count: 1,
      aspectRatio: '1:1',
      resolution: null,
      quality: 'high',
      background: 'auto',
      references: [],
      seed: null,
    },
    outputs: [],
    seedUsed: null,
    cost: {
      pricingVersion: 0,
      currency: 'USD',
      unit: 'token',
      estimatedUsd: 0,
      actualUsd: null,
      priceSource: 'mock',
      billed: null,
    },
    ...overrides,
  }
}

describe('job image records', () => {
  it('drops an attached active record from Jobs', () => {
    const attached = image('3f2504e0-4f89-41d3-9a0c-0305e82c3301', {
      attachedTo: { recordId: 'source', versionId: 'version-1' },
    })

    const plain = image('3f2504e0-4f89-41d3-9a0c-0305e82c3302')

    expect(isImageActive(attached)).toBe(true)

    const listed = [attached, plain]
    const jobs = jobImageRecords(listed)

    // The same API list still feeds spend. Only the Jobs view drops the run.
    expect(listed).toContain(attached)

    const entries = buildJobEntries({
      sources: {
        videoRecords: [],
        imageRecords: jobs,
        toolRuns: [],
        downloads: [],
      },
    })

    expect(
      entries.map((entry) => {
        return entry.id
      }),
    ).toEqual([`image:${plain.id}`])
  })
})
