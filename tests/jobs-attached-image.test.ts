// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'

import { editCoverRef } from '@/core/edits/edit-stack-types'
import { type ImageRecord, isImageActive } from '@/core/schemas/image-record'
import { buildJobEntries } from '@/features/history/list/jobs-model'
import { jobImageRecords } from '@/features/history/list/use-jobs'
import { thumbUrl } from '@/lib/api/media-urls'

const SOURCE_ID = '3f2504e0-4f89-41d3-9a0c-0305e82c3310'
const VERSION_ID = '3f2504e0-4f89-41d3-9a0c-0305e82c3311'
const ATTACHED_ID = '3f2504e0-4f89-41d3-9a0c-0305e82c3301'
const PLAIN_ID = '3f2504e0-4f89-41d3-9a0c-0305e82c3302'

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

function maskRun(overrides: Partial<ImageRecord> = {}): ImageRecord {
  return image(ATTACHED_ID, {
    attachedTo: { recordId: SOURCE_ID, versionId: VERSION_ID },
    preset: { id: 'custom.cu1.image', title: 'SDXL Image (local)', slug: 'sdxl-image' },
    submit: { stage: 'grace', notBefore: '2026-01-01T00:00:10.000Z' },
    ...overrides,
  })
}

function entriesFor(records: ImageRecord[]) {
  return buildJobEntries({
    sources: {
      videoRecords: [],
      imageRecords: jobImageRecords(records),
      toolRuns: [],
      downloads: [],
    },
  })
}

describe('job image records with attached mask runs', () => {
  it('lists an attached active mask run with the source version thumb and mask title', () => {
    const attached = maskRun()
    const plain = image(PLAIN_ID)

    expect(isImageActive(attached)).toBe(true)

    const entries = entriesFor([attached, plain])

    expect(
      entries.map((entry) => {
        return entry.id
      }),
    ).toEqual([`image:${ATTACHED_ID}`, `image:${PLAIN_ID}`])

    const mask = entries[0]

    expect(mask?.category).toBe('image')
    expect(mask?.group).toBe('running')
    expect(mask?.title).toBe('Mask edit · SDXL Image (local)')
    expect(mask?.statusText).toBe('Processing')

    expect(mask?.thumbSrc).toBe(
      thumbUrl({
        ref: editCoverRef({ recordId: SOURCE_ID, versionId: VERSION_ID }),
        v: attached.updatedAt,
      }),
    )

    expect(mask?.cancel).toEqual({ kind: 'image', recordId: ATTACHED_ID })

    expect(mask?.target).toEqual({
      kind: 'history',
      itemId: SOURCE_ID,
      recordId: SOURCE_ID,
      recordKind: 'image',
      versionId: VERSION_ID,
    })
  })

  it('keeps a failed mask run with a retry action', () => {
    const failed = maskRun({ status: 'failed' })

    const entries = entriesFor([failed])

    expect(entries).toHaveLength(1)

    const entry = entries[0]

    expect(entry?.group).toBe('waiting')
    expect(entry?.isActive).toBe(false)
    expect(entry?.statusText).toBe('Failed')
    expect(entry?.retry).toEqual({ kind: 'mask', recordId: ATTACHED_ID })
    expect(entry?.cancel).toEqual({ kind: 'mask-dismiss', recordId: ATTACHED_ID })
  })

  it('drops a finished mask run', () => {
    const done = maskRun({ status: 'completed' })

    expect(jobImageRecords([done])).toEqual([])
    expect(entriesFor([done])).toEqual([])
  })
})
