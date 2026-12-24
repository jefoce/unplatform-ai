// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { HistoryTile } from '@/features/history/list/HistoryTile'

import type { ImageOutput, ImageRecord } from '../src/core/schemas/image-record'
import { imageItems } from '../src/lib/feed/image-items'
import { videoItem } from '../src/lib/feed/video-item'
import { handleNoop, Observer, record } from './helpers/history'
import { required } from './helpers/required'

const clipboardSupport = vi.hoisted(() => {
  return vi.fn()
})

const platformMock = vi.hoisted(() => {
  return {
    confirm: vi.fn(),
    saveVideo: vi.fn(),
    saveVideos: vi.fn(),
    saveImages: vi.fn(),
    copyClipboard: vi.fn(),
  }
})

vi.mock('@/lib/api/images', () => {
  return {
    cancelImageRequest: vi.fn(),
    createImage: vi.fn(),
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

vi.mock('@/lib/api/clipboard', () => {
  return { prepareClipboardCopy: vi.fn(), fetchClipboardPng: vi.fn() }
})

vi.mock('@/lib/fetcher', () => {
  return {
    apiDelete: vi.fn(),
    apiPatch: vi.fn(),
    apiPost: vi.fn(),
    fetcher: vi.fn(() => {
      return Promise.resolve({ endpoints: [] })
    }),
    ApiError: class ApiError extends Error {
      status = 0
    },
  }
})

vi.mock('@/lib/platform', () => {
  return { platform: platformMock }
})

vi.mock('@/lib/platform/clipboard-support', () => {
  return { clipboardSupport }
})

vi.mock('sonner', () => {
  return { toast: { success: vi.fn(), error: vi.fn() } }
})

const MAC_SUPPORT = {
  surface: 'desktop' as const,
  os: 'macos' as const,
  canCopyImage: true,
  canCopyFile: true,
}

const BROWSER_SUPPORT = {
  surface: 'browser' as const,
  os: 'macos' as const,
  canCopyImage: true,
  canCopyFile: false,
}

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

function imageRecord(isSaved: boolean): ImageRecord {
  const createdAt = '2026-01-01T00:00:00.000Z'

  return {
    id: RECORD_ID,
    createdAt,
    updatedAt: createdAt,
    status: isSaved ? 'completed' : 'failed',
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
    outputs: isSaved
      ? [savedOutput()]
      : [{ id: OUTPUT_ID, index: 0, status: 'failed', error: 'No' }],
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
  clipboardSupport.mockReset()
  clipboardSupport.mockReturnValue(MAC_SUPPORT)
  vi.stubGlobal('IntersectionObserver', Observer)
  vi.stubGlobal('ResizeObserver', Observer)
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('clipboard menu entries', () => {
  it('places Copy right after Download in completed image menus', async () => {
    const [item] = imageItems(imageRecord(true))

    render(imageTile(required(item, 'image item')))
    await openMenu()

    const items = screen.getAllByRole('menuitem')

    const labels = items.map((node) => {
      return node.getAttribute('aria-label') ?? node.textContent.trim()
    })

    const download = screen.getByRole('menuitem', { name: 'Download' })
    const copy = screen.getByRole('menuitem', { name: 'Copy' })

    expect(labels.length).toBeGreaterThan(0)
    expect(items.indexOf(copy)).toBe(items.indexOf(download) + 1)
    expect(copy.textContent).toContain('Cmd+C')
  })

  it('uses the image-only label on Linux without file clipboard support', async () => {
    clipboardSupport.mockReturnValue({
      surface: 'desktop',
      os: 'linux',
      canCopyImage: true,
      canCopyFile: false,
    })

    const [item] = imageItems(imageRecord(true))

    render(imageTile(required(item, 'image item')))
    await openMenu()

    expect(screen.getByRole('menuitem', { name: 'Copy image' })).not.toBeNull()
    expect(screen.queryByRole('menuitem', { name: 'Copy' })).toBeNull()
    expect(screen.getByRole('menuitem', { name: 'Copy image' }).textContent).toContain('Ctrl+C')
  })

  it('puts Copy in the download slot for completed desktop videos', async () => {
    const video = videoItem(record('completed-video'))

    render(<HistoryTile item={video} zoom={0} onOpen={handleNoop} mediaWidth={0} />)
    await openMenu()

    const items = screen.getAllByRole('menuitem')
    const reveal = screen.getByRole('menuitem', { name: 'Show in folder' })
    const copy = screen.getByRole('menuitem', { name: 'Copy' })

    expect(items.indexOf(copy)).toBe(items.indexOf(reveal) + 1)
  })

  it('hides Copy for browser videos and failed images', async () => {
    clipboardSupport.mockReturnValue(BROWSER_SUPPORT)

    const video = videoItem(record('browser-video'))

    const { unmount } = render(
      <HistoryTile item={video} zoom={0} onOpen={handleNoop} mediaWidth={0} />,
    )

    await openMenu()

    expect(screen.queryByRole('menuitem', { name: 'Copy' })).toBeNull()

    unmount()
    cleanup()

    const [failed] = imageItems(imageRecord(false))

    render(imageTile(required(failed, 'failed image item')))

    await openMenu()

    expect(screen.queryByRole('menuitem', { name: 'Copy' })).toBeNull()
  })
})
