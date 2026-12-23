// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { HistoryTile } from '@/features/history/list/HistoryTile'

import type { ImageOutput, ImageRecord } from '../src/core/schemas/image-record'
import { imageItems } from '../src/lib/feed/output-items'
import { handleNoop, Observer } from './helpers/history'
import { required } from './helpers/required'

const createImage = vi.hoisted(() => {
  return vi.fn()
})

vi.mock('@/lib/api/images', () => {
  return {
    cancelImageRequest: vi.fn(),
    createImage,
    deleteImageOutput: vi.fn(),
    deleteImageRecord: vi.fn(),
    refreshImages: vi.fn(),
    revealImageOutput: vi.fn(),
    setOutputFavorite: vi.fn(),
    useImageOutputAsFrame: vi.fn(),
  }
})

vi.mock('@/lib/api/generations', () => {
  return {
    cancelGenerationRequest: vi.fn(),
    captureGenerationFrame: vi.fn(),
    createGeneration: vi.fn(),
    deleteGeneration: vi.fn(),
    fetchGenerationsByIds: vi.fn(),
    fetchUploadsByIds: vi.fn(),
    retryDownloadRequest: vi.fn(),
    revealGeneration: vi.fn(),
    setFavorite: vi.fn(),
  }
})

vi.mock('@/lib/api/credits', () => {
  return { refreshCredits: vi.fn() }
})

vi.mock('@/lib/api/uploads', () => {
  return { linkFolderFile: vi.fn(), linkGenerationFile: vi.fn(), linkUpload: vi.fn() }
})

vi.mock('@/lib/fetcher', () => {
  return {
    apiDelete: vi.fn(),
    apiPatch: vi.fn(),
    apiPost: vi.fn(),
    fetcher: vi.fn(),
    ApiError: class ApiError extends Error {
      status = 0
    },
  }
})

vi.mock('@/lib/platform', () => {
  return { platform: { confirm: vi.fn(), saveImages: vi.fn() } }
})

vi.mock('sonner', () => {
  return { toast: { success: vi.fn(), error: vi.fn() } }
})

const RECORD_ID = '3f2504e0-4f89-41d3-9a0c-0305e82c3301'
const OUTPUT_ID = '3f2504e0-4f89-41d3-9a0c-0305e82c3302'

function savedOutput(): ImageOutput {
  return {
    id: OUTPUT_ID,
    index: 0,
    status: 'saved',
    file: 'image-0.png',
    mediaType: 'image/png',
    width: 1024,
    height: 1024,
    bytes: 2048,
    favorite: false,
    seed: null,
  }
}

function imageRecord(): ImageRecord {
  const createdAt = '2026-01-01T00:00:00.000Z'

  return {
    id: RECORD_ID,
    createdAt,
    updatedAt: createdAt,
    status: 'completed',
    provider: 'openrouter',
    preset: { id: 'gpt-image-2.5-sunburst', title: 'GPT Image 2.5 Sunburst', slug: 'sunburst' },
    input: {
      presetId: 'gpt-image-2.5-sunburst',
      prompt: 'a cat',
      count: 1,
      aspectRatio: '1:1',
      resolution: null,
      quality: 'high',
      background: 'auto',
      references: [],
      seed: 123,
    },
    outputs: [savedOutput()],
    seedUsed: 123,
    cost: {
      pricingVersion: 0,
      currency: 'USD',
      unit: 'token',
      estimatedUsd: 0.2,
      actualUsd: null,
      priceSource: 'mock',
      billed: null,
    },
  }
}

function imageTile(item: ReturnType<typeof imageItems>[number]) {
  return <HistoryTile item={item} zoom={0} onOpen={handleNoop} mediaWidth={0} />
}

async function openMenu(): Promise<void> {
  fireEvent.pointerDown(screen.getByRole('button', { name: 'More actions' }), {
    button: 0,
    ctrlKey: false,
  })

  await screen.findByRole('menuitem', { name: 'Reuse prompt' })
}

beforeEach(() => {
  createImage.mockReset()
  vi.stubGlobal('IntersectionObserver', Observer)
  vi.stubGlobal('ResizeObserver', Observer)
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('history menu confirms', () => {
  it('opens menu delete and regenerate in the shared host and cancels cleanly', async () => {
    const [item] = imageItems(imageRecord())

    render(imageTile(required(item, 'image item')))

    await openMenu()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete' }))

    const deleteDialog = await screen.findByRole('dialog')

    expect(within(deleteDialog).getAllByText('Delete image?')).not.toHaveLength(0)

    fireEvent.click(within(deleteDialog).getByRole('button', { name: 'Cancel' }))

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull()
    })

    await openMenu()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Regenerate' }))

    const regenerateDialog = await screen.findByRole('dialog')

    expect(within(regenerateDialog).getByText('Regenerate 1 image for ≈ $0.125?')).not.toBeNull()

    fireEvent.click(within(regenerateDialog).getByRole('button', { name: 'Cancel' }))

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull()
    })

    expect(createImage).not.toHaveBeenCalled()
  })
})
