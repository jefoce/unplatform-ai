import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { ToolRecord } from '@/core/schemas/tool-record'
import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import { useHistoryVersionStore } from '@/features/shared/history-version-store'
import { mattingBody, startRemoveBackground } from '@/features/tools/matting-action'
import { startToolRun } from '@/features/tools/tool-run'
import { trackToolRun } from '@/features/tools/tool-run-track'
import { startUpscale, upscaleBody } from '@/features/tools/upscale-action'
import { createTool, getTool } from '@/lib/api/tools'

import { imageItem } from './helpers/image-details-fixture'

vi.mock('@/lib/api/tools', () => {
  return { createTool: vi.fn(), getTool: vi.fn() }
})

vi.mock('@/lib/history-feed-refresh', () => {
  return { refreshHistoryFeeds: vi.fn().mockResolvedValue(undefined) }
})

vi.mock('@/lib/image-feed-refresh', () => {
  return { refreshImages: vi.fn().mockResolvedValue(undefined) }
})

vi.mock('@/lib/api/edits', () => {
  return { getEditStack: vi.fn() }
})

vi.mock('swr', () => {
  return { mutate: vi.fn().mockResolvedValue(undefined) }
})

function queuedRecord(): ToolRecord {
  const now = new Date().toISOString()

  return {
    id: 'tool-one',
    createdAt: now,
    updatedAt: now,
    role: 'upscale',
    engine: 'builtin',
    source: { recordKind: 'image', recordId: 'record-one', outputId: 'version-one' },
    fromVersionId: null,
    inputs: { scale: 2, modelId: 'realesr-anime6b' },
    status: 'queued',
    cost: { currency: 'USD', estimatedUsd: 0, actualUsd: null, priceSource: 'mock' },
    outputs: [],
  }
}

function mattingSource(): ToolAvailabilityEntry {
  return {
    role: 'remove_background',
    engine: 'builtin',
    endpointId: null,
    modelId: 'u2net',
    title: 'u2net',
    kind: 'image',
    maskMax: 0,
    priceUsd: null,
    tier: 'fast',
    installed: true,
    outdated: false,
    minFreeMemoryMb: 2048,
    sizeBytes: 165_687_840,
    toolOptions: [],
    restore: null,
    fps: null,
  }
}

function upscaleSource(): ToolAvailabilityEntry {
  return {
    role: 'upscale',
    engine: 'builtin',
    endpointId: null,
    modelId: 'realesr-anime6b',
    title: 'realesr-anime6b',
    kind: 'image',
    maskMax: 0,
    priceUsd: null,
    tier: 'quality',
    installed: true,
    outdated: false,
    minFreeMemoryMb: 4096,
    sizeBytes: 16_624_110,
    toolOptions: [],
    restore: null,
    fps: null,
  }
}

beforeEach(() => {
  vi.mocked(createTool).mockResolvedValue(queuedRecord())
  vi.mocked(getTool).mockResolvedValue({ ...queuedRecord(), status: 'completed' })
  useHistoryVersionStore.setState({ viewed: null })
})

describe('tool run payloads', () => {
  it('sends the selected upscale tier', () => {
    const body = upscaleBody({
      item: imageItem(),
      scale: 2,
      modelId: 'realesr-anime6b',
      source: upscaleSource(),
    })

    expect(body).toMatchObject({
      engine: 'builtin',
      inputs: { scale: 2, modelId: 'realesr-anime6b' },
    })
  })

  it('sends the default upscale tier when the fast pack is selected', async () => {
    await startUpscale({
      item: imageItem(),
      scale: 4,
      modelId: 'realesr-x4v3',
      source: upscaleSource(),
      fromVersionId: null,
    })

    expect(createTool).toHaveBeenCalledWith(
      expect.objectContaining({
        inputs: { scale: 4, modelId: 'realesr-x4v3' },
      }),
    )
  })

  it('sends the requested version as the parent', async () => {
    const item = imageItem()
    const versionId = '3f2504e0-4f89-41d3-9a0c-0305e82c3303'

    await startUpscale({
      item,
      scale: 2,
      modelId: 'realesr-anime6b',
      source: upscaleSource(),
      fromVersionId: versionId,
    })

    expect(createTool).toHaveBeenCalledWith(expect.objectContaining({ fromVersionId: versionId }))
  })

  it('sends the selected matting tier', () => {
    const body = mattingBody({
      item: imageItem(),
      source: mattingSource(),
      edge: 'soft',
    })

    expect(body).toMatchObject({
      engine: 'builtin',
      inputs: { edge: 'soft', modelId: 'u2net' },
    })
  })

  it('queues the selected matting tier', async () => {
    await startRemoveBackground({
      item: imageItem(),
      source: mattingSource(),
      edge: 'soft',
      fromVersionId: null,
    })

    expect(createTool).toHaveBeenCalledWith(
      expect.objectContaining({
        engine: 'builtin',
        inputs: { edge: 'soft', modelId: 'u2net' },
      }),
    )
  })
})

describe('tool run tracking', () => {
  it('calls the completion handler once', async () => {
    vi.mocked(getTool)
      .mockResolvedValueOnce({ ...queuedRecord(), status: 'running', progress: 40 })
      .mockResolvedValue({ ...queuedRecord(), status: 'completed', progress: 100 })

    const tool = await startToolRun(
      upscaleBody({ item: imageItem(), scale: 2, modelId: 'x', source: upscaleSource() }),
    )

    const handler = vi.fn()

    const [first, second] = await Promise.all([
      trackToolRun(tool.id).onComplete(handler),
      trackToolRun(tool.id).onComplete(),
    ])

    expect(handler).toHaveBeenCalledTimes(1)
    expect(first.status).toBe('completed')
    expect(second.status).toBe('completed')
  })
})
