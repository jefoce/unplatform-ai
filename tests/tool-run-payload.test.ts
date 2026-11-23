import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { ToolRecord } from '@/core/schemas/tool-record'
import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import { startRemoveBackground } from '@/features/tools/matting-action'
import { startUpscale } from '@/features/tools/upscale-action'
import { createTool } from '@/lib/api/tools'

import { imageItem } from './helpers/image-details-fixture'

vi.mock('@/lib/api/tools', () => {
  return { createTool: vi.fn(), getTool: vi.fn() }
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
    inputs: { scale: 2 },
    status: 'queued',
    cost: { currency: 'USD', estimatedUsd: 0, actualUsd: null, priceSource: 'mock' },
    outputs: [],
  }
}

function mattingSource(): ToolAvailabilityEntry {
  return {
    role: 'remove_background',
    engine: 'builtin',
    provider: null,
    endpointId: null,
    modelId: 'u2net',
    title: 'u2net',
    kind: 'image',
    maskMax: 0,
    tier: 'fast',
    installed: true,
    minFreeMemoryMb: 2048,
    sizeBytes: 165_687_840,
  }
}

beforeEach(() => {
  vi.mocked(createTool).mockResolvedValue(queuedRecord())
})

describe('tool run payloads', () => {
  it('sends the selected upscale tier', async () => {
    await startUpscale({
      item: imageItem(),
      scale: 2,
      modelId: 'realesr-anime6b',
      fromVersionId: null,
    })

    expect(createTool).toHaveBeenCalledWith(
      expect.objectContaining({
        engine: 'builtin',
        inputs: { scale: 2, modelId: 'realesr-anime6b' },
      }),
    )
  })

  it('sends the default upscale tier when the fast pack is selected', async () => {
    await startUpscale({
      item: imageItem(),
      scale: 4,
      modelId: 'realesr-x4v3',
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

    await startUpscale({ item, scale: 2, modelId: 'realesr-anime6b', fromVersionId: versionId })

    expect(createTool).toHaveBeenCalledWith(expect.objectContaining({ fromVersionId: versionId }))
  })

  it('sends the selected matting tier', async () => {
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
