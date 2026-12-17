import { describe, expect, it } from 'vitest'

import type { ImageRecord } from '@/core/schemas/image-record'
import { imageFeedItems } from '@/features/workspace/image-feed-items'

import { imageRecord } from './helpers/image-record'

const SOURCE_ID = '11111111-1111-4111-8111-111111111111'
const RUN_ID = '22222222-2222-4222-8222-222222222222'
const UPLOAD_ID = '33333333-3333-4333-8333-333333333333'

function savedOutput() {
  return {
    id: '44444444-4444-4444-8444-444444444444',
    index: 0,
    status: 'saved' as const,
    file: 'image-0.png',
    mediaType: 'image/png' as const,
    width: 512,
    height: 512,
    bytes: 10,
    favorite: false,
    seed: null,
  }
}

function source(): ImageRecord {
  return imageRecord({
    id: SOURCE_ID,
    status: 'completed',
    outputs: [savedOutput()],
  })
}

function attached(params: { status: ImageRecord['status']; id?: string; createdAt?: string }) {
  return imageRecord({
    id: params.id ?? RUN_ID,
    createdAt: params.createdAt ?? '2026-01-02T00:00:00.000Z',
    status: params.status,
    attachedTo: { recordId: SOURCE_ID, versionId: 'base-version' },
  })
}

function upload(): ImageRecord {
  return imageRecord({ id: UPLOAD_ID, status: 'completed', outputs: [savedOutput()] })
}

describe('image feed items', () => {
  it('never makes a standalone card for an attached run', () => {
    const items = imageFeedItems([source(), attached({ status: 'saving' })])

    expect(items).toHaveLength(1)
    expect(items[0]?.recordId).toBe(SOURCE_ID)

    expect(items[0]?.maskRun).toEqual({
      id: RUN_ID,
      isFailed: false,
      estimatedUsd: 0,
      graceNotBefore: null,
    })
  })

  it('marks the source card failed when the attached run failed', () => {
    const items = imageFeedItems([source(), attached({ status: 'failed' })])

    expect(items).toHaveLength(1)
    expect(items[0]?.maskRun?.isFailed).toBe(true)
  })

  it('keeps a card for an upload with no source record', () => {
    const items = imageFeedItems([source(), upload(), attached({ status: 'saving' })])

    expect(
      items.map((item) => {
        return item.recordId
      }),
    ).toEqual([SOURCE_ID, UPLOAD_ID])

    expect(items[0]?.maskRun?.id).toBe(RUN_ID)
  })

  it('shows the newest run when two attached runs target the same source', () => {
    const older = attached({ status: 'failed', id: RUN_ID, createdAt: '2026-01-02T00:00:00.000Z' })

    const newer = attached({
      status: 'saving',
      id: '55555555-5555-4555-8555-555555555555',
      createdAt: '2026-01-03T00:00:00.000Z',
    })

    const items = imageFeedItems([source(), older, newer])

    expect(items[0]?.maskRun?.id).toBe(newer.id)
    expect(items[0]?.maskRun?.isFailed).toBe(false)
  })
})
