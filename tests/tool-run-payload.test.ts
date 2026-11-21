import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { ToolRecord } from '@/core/schemas/tool-record'
import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import { useHistoryVersionStore } from '@/features/shared/history-version-store'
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
  useHistoryVersionStore.setState({ viewed: null })
})

describe('tool run payloads', () => {
  it('sends the selected upscale tier', async () => {
    await startUpscale({ item: imageItem(), scale: 2, modelId: 'realesr-anime6b' })

    expect(createTool).toHaveBeenCalledWith(
      expect.objectContaining({
        engine: 'builtin',
        inputs: { scale: 2, modelId: 'realesr-anime6b' },
      }),
    )
  })

  it('sends the default upscale tier when the fast pack is selected', async () => {
    await startUpscale({ item: imageItem(), scale: 4, modelId: 'realesr-x4v3' })

    expect(createTool).toHaveBeenCalledWith(
      expect.objectContaining({
        inputs: { scale: 4, modelId: 'realesr-x4v3' },
      }),
    )
  })

  it('sends the viewed version as the parent', async () => {
    const item = imageItem()
    const versionId = '3f2504e0-4f89-41d3-9a0c-0305e82c3303'

    useHistoryVersionStore.setState({ viewed: { recordId: item.recordId, versionId } })

    await startUpscale({ item, scale: 2, modelId: 'realesr-anime6b' })

    expect(createTool).toHaveBeenCalledWith(expect.objectContaining({ fromVersionId: versionId }))
  })

  it('sends the selected matting tier', async () => {
    await startRemoveBackground({
      item: imageItem(),
      source: mattingSource(),
      edge: 'soft',
    })

    expect(createTool).toHaveBeenCalledWith(
      expect.objectContaining({
        engine: 'builtin',
        inputs: { edge: 'soft', modelId: 'u2net' },
      }),
    )
  })
})
