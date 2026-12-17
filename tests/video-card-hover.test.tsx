// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { HistoryTile } from '@/features/history/list/HistoryTile'

import { videoItem } from '../src/lib/feed/output-items'
import { handleNoop, Observer, record } from './helpers/history'

const playMock = vi.hoisted(() => {
  return vi.fn(() => {
    return Promise.resolve()
  })
})

const pauseMock = vi.hoisted(() => {
  return vi.fn()
})

const platformMock = vi.hoisted(() => {
  return {
    confirm: vi.fn(),
    saveVideo: vi.fn(),
    saveVideos: vi.fn(),
    saveImages: vi.fn(),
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
  return { platform: platformMock }
})

vi.mock('sonner', () => {
  return { toast: { success: vi.fn(), error: vi.fn() } }
})

beforeEach(() => {
  vi.stubGlobal('IntersectionObserver', Observer)
  vi.stubGlobal('ResizeObserver', Observer)
  playMock.mockClear()
  pauseMock.mockClear()

  Object.defineProperty(HTMLMediaElement.prototype, 'play', {
    configurable: true,
    value: playMock,
  })

  Object.defineProperty(HTMLMediaElement.prototype, 'pause', {
    configurable: true,
    value: pauseMock,
  })

  Object.defineProperty(HTMLMediaElement.prototype, 'load', {
    configurable: true,
    value: vi.fn(),
  })
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('video card hover playback', () => {
  it('has no play button overlay and plays muted on hover', () => {
    const { container } = render(
      <HistoryTile item={videoItem(record('v'))} zoom={0} onOpen={handleNoop} mediaWidth={0} />,
    )

    expect(screen.queryByRole('button', { name: 'Play video' })).toBeNull()

    const player = container.querySelector('[data-player-root]')

    if (player === null) {
      throw new Error('video player root missing')
    }

    fireEvent.pointerOver(player)

    const video = container.querySelector('video')

    expect(video).not.toBeNull()
    expect(video?.muted).toBe(true)
    expect(video?.loop).toBe(true)
    expect(playMock).toHaveBeenCalled()

    fireEvent.pointerOut(player)
    expect(pauseMock).toHaveBeenCalled()
  })

  it('keeps the card chrome inside the card stacking context', () => {
    const { container } = render(
      <HistoryTile item={videoItem(record('v'))} zoom={0} onOpen={handleNoop} mediaWidth={0} />,
    )

    const tile = container.querySelector('[data-landmark="history-tile"]')

    expect(tile?.className).toContain('isolate')
    expect(container.querySelector('.z-40')).toBeNull()
  })
})
