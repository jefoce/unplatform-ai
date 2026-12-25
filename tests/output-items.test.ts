import { describe, expect, it } from 'vitest'

import type { ImageOutput, ImageRecord } from '../src/core/schemas/image-record'
import { isImageItem, isVideoItem, itemAspect } from '../src/lib/feed/history-item'
import { imageItems } from '../src/lib/feed/image-items'
import { posterForWidth } from '../src/lib/feed/record-media'
import { sourceLabelOf } from '../src/lib/feed/tool-view'
import { videoItem } from '../src/lib/feed/video-item'
import { record } from './helpers/history'

const savedOutput = (id: string, index: number): ImageOutput => {
  return {
    id,
    index,
    status: 'saved',
    file: `${id}.png`,
    mediaType: 'image/png',
    width: 1024,
    height: 768,
    bytes: 2048,
    favorite: false,
    seed: null,
  }
}

function imageRecord(overrides: Partial<ImageRecord> = {}): ImageRecord {
  return {
    id: '3f2504e0-4f89-41d3-9a0c-0305e82c3301',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    status: 'completed',
    provider: 'openrouter',
    preset: { id: 'nano-banana-2', title: 'Nano Banana', slug: 'nano-banana-2' },
    input: {
      presetId: 'nano-banana-2',
      prompt: 'a cat',
      count: 2,
      aspectRatio: '3:2',
      resolution: '1K',
      quality: null,
      background: null,
      references: [],
      seed: null,
    },
    outputs: [savedOutput('3f2504e0-4f89-41d3-9a0c-0305e82c3302', 0)],
    seedUsed: null,
    cost: {
      pricingVersion: 0,
      currency: 'USD',
      unit: 'image',
      estimatedUsd: 0.02,
      actualUsd: 0.02,
      priceSource: 'mock',
      billed: true,
    },
    ...overrides,
  }
}

describe('video items', () => {
  it('maps a record to one selectable video tile', () => {
    const source = record('video-1')
    const item = videoItem(source)

    expect(item.recordKind).toBe('video')
    expect(item.mediaSrc).toBe('/api/media/videos/video-1.mp4')
    expect(item.source).toBe(source)
    expect(isVideoItem(item)).toBe(true)
    expect(isImageItem(item)).toBe(false)
    expect(itemAspect(item)).toBeCloseTo(16 / 9)
  })

  it('sizes the poster for the rendered width', () => {
    const poster = posterForWidth({
      record: record('video-1'),
      mediaWidth: 400,
      devicePixelRatio: 2,
    })

    expect(poster).toContain('/api/thumbs')
    expect(poster).toContain('w=')
  })
})

describe('image items', () => {
  it('builds one item per saved output', () => {
    const items = imageItems(imageRecord())

    expect(items).toHaveLength(1)
    expect(items[0]?.recordKind).toBe('image')
    expect(items[0]?.mediaSrc).toContain('/api/media/images/')
    expect(items[0]?.canSelect).toBe(true)
  })

  it('fills the planned count while an image run is pending', () => {
    const items = imageItems(imageRecord({ status: 'submitting', outputs: [] }))

    expect(items).toHaveLength(2)
    expect(items[0]?.output).toBeNull()
    expect(items[0]?.canSelect).toBe(false)
  })

  it('titles a pending mask run Mask edit and shows the source thumb', () => {
    const items = imageItems(
      imageRecord({
        status: 'submitting',
        attachedTo: { recordId: '3f2504e0-4f89-41d3-9a0c-0305e82c3309', versionId: 'v1' },
        outputs: [],
      }),
    )

    expect(items[0]?.modelTitle).toBe('Mask edit')
    expect(items[0]?.thumbSrc).toContain('/api/thumbs')
    expect(items[0]?.thumbSrc).toContain('3f2504e0-4f89-41d3-9a0c-0305e82c3309')
  })

  it('titles a failed mask run Mask edit and shows the source thumb', () => {
    const items = imageItems(
      imageRecord({
        status: 'failed',
        attachedTo: { recordId: '3f2504e0-4f89-41d3-9a0c-0305e82c3309', versionId: 'v1' },
        outputs: [],
      }),
    )

    expect(items[0]?.status).toBe('failed')
    expect(items[0]?.modelTitle).toBe('Mask edit')
    expect(items[0]?.thumbSrc).toContain('3f2504e0-4f89-41d3-9a0c-0305e82c3309')
  })
})

describe('tool source label', () => {
  it('names the source record and adds its version unless it is the original', () => {
    expect(sourceLabelOf({ sourceTitle: 'Qwen 2.1 Head Swap', sourceVersionNumber: 3 })).toBe(
      'from Qwen 2.1 Head Swap · V3',
    )

    expect(sourceLabelOf({ sourceTitle: 'Qwen 2.1 Head Swap', sourceVersionNumber: 1 })).toBe(
      'from Qwen 2.1 Head Swap',
    )

    expect(sourceLabelOf({ sourceTitle: 'Qwen 2.1 Head Swap', sourceVersionNumber: null })).toBe(
      'from Qwen 2.1 Head Swap',
    )
  })

  it('never prints a missing title as an id', () => {
    expect(sourceLabelOf({ sourceTitle: null, sourceVersionNumber: null })).toBe('from the source')
  })

  it('hides an id-shaped title kept by an old record', () => {
    expect(
      sourceLabelOf({
        sourceTitle: '0525d557-19ba-447e-952b-4deb9312b478',
        sourceVersionNumber: null,
      }),
    ).toBe('from the source')
  })
})
