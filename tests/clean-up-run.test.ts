import sharp from 'sharp'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

import type * as EngineModule from '@/server/tools/clean-up/engine'
import { runCleanUpTool } from '@/server/tools/clean-up/run'
import type * as SourceModule from '@/server/tools/source'

const mocks = vi.hoisted(() => {
  return {
    cleanUpImage: vi.fn<(params: { mask: Uint8Array }) => Promise<unknown>>(),
    loadTool: vi.fn(),
    resolveToolSource: vi.fn(),
  }
})

vi.mock('@/server/tools/clean-up/engine', async (importOriginal) => {
  const actual = await importOriginal<typeof EngineModule>()

  return { ...actual, cleanUpImage: mocks.cleanUpImage }
})

vi.mock('@/server/repos/tools', () => {
  return { loadTool: mocks.loadTool }
})

vi.mock('@/server/tools/source', async (importOriginal) => {
  const actual = await importOriginal<typeof SourceModule>()

  return { ...actual, resolveToolSource: mocks.resolveToolSource }
})

const PREVIOUS_MOCK = process.env.CLEAN_UP_MOCK

const NOW = '2026-01-01T00:00:00.000Z'

function legacyMaskPng(): Promise<Buffer> {
  const pixels = Buffer.from([255, 255, 255, 255, 0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0, 255])

  return sharp(pixels, { raw: { width: 2, height: 2, channels: 4 } })
    .png()
    .toBuffer()
}

describe('run clean up tool', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    process.env.CLEAN_UP_MOCK = '1'
  })

  afterAll(() => {
    if (PREVIOUS_MOCK === undefined) {
      delete process.env.CLEAN_UP_MOCK

      return
    }

    process.env.CLEAN_UP_MOCK = PREVIOUS_MOCK
  })

  it('applies a legacy mask data URL', async () => {
    const png = await legacyMaskPng()
    const dataUrl = `data:image/png;base64,${png.toString('base64')}`

    mocks.loadTool.mockResolvedValue({
      id: 'tool-1',
      createdAt: NOW,
      updatedAt: NOW,
      role: 'clean_up',
      engine: 'builtin',
      source: { uploadId: 'upload-1' },
      inputs: { engine: 'fast', mask: dataUrl },
      status: 'queued',
      cost: { currency: 'USD', estimatedUsd: 0, actualUsd: null, priceSource: 'unknown' },
      outputs: [],
    })

    mocks.resolveToolSource.mockResolvedValue({
      recordId: 'record-1',
      file: '/tmp/source.png',
      ref: 'images/source.png',
      width: 2,
      height: 2,
      hasAlpha: true,
      parentVersionId: null,
    })

    mocks.cleanUpImage.mockResolvedValue({
      data: Buffer.from([0]),
      width: 1,
      height: 1,
      ext: 'png',
      hasAlpha: true,
    })

    const outputs = await runCleanUpTool({ id: 'tool-1' })

    expect(outputs).toHaveLength(1)
    expect(mocks.cleanUpImage).toHaveBeenCalledTimes(1)

    const captured = mocks.cleanUpImage.mock.calls[0]?.[0]

    expect(Array.from(captured?.mask ?? [])).toEqual([255, 0, 0, 0])
  })
})
