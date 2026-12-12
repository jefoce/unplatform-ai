// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { HistoryModal } from '@/features/history/list/HistoryModal'
import { HistoryTile } from '@/features/history/list/HistoryTile'
import { isActive } from '@/features/player/player-slots'
import { useHistoryViewerStore } from '@/features/shared/history-viewer-store'

import { AUTOPLAY_DELAY_MS, ZOOM_DEFAULT } from '../src/core/constants'
import type { GenerationRecord } from '../src/core/schemas/generation-record'
import { itemOf, Observer, record, releaseAllSlots } from './helpers/history'

vi.mock('@/lib/api/tools', async () => {
  const actual = await vi.importActual('@/lib/api/tools')

  return { ...actual, listTools: vi.fn().mockResolvedValue([]) }
})

vi.mock('@/lib/fetcher', () => {
  return {
    apiPost: vi.fn(),
    apiDelete: vi.fn(),
    apiPatch: vi.fn(),
    fetcher: vi.fn(),
    ApiError: class ApiError extends Error {
      status = 0
    },
  }
})

vi.mock('@/lib/platform', () => {
  return {
    platform: { confirm: vi.fn(), saveVideo: vi.fn(), saveVideos: vi.fn() },
  }
})

vi.mock('sonner', () => {
  return { toast: { success: vi.fn(), error: vi.fn() } }
})

const play = vi.fn(() => {
  return Promise.resolve()
})

const pause = vi.fn()
const load = vi.fn()

function modal(selectedRecord: GenerationRecord) {
  return (
    <HistoryModal
      item={itemOf(selectedRecord)}
      viewOrder={['a', 'b']}
      hasMore={false}
      isLoadingMore={false}
      onLoadMore={vi.fn()}
    />
  )
}

async function advance(ms: number): Promise<void> {
  await act(async () => {
    vi.advanceTimersByTime(ms)
  })
}

function clickPlay(): void {
  const [button] = screen.getAllByRole('button', { name: 'Play' })

  if (button === undefined) {
    throw new Error('The player has no play button')
  }

  fireEvent.click(button)
}

beforeEach(() => {
  vi.useFakeTimers()
  useHistoryViewerStore.getState().close()
  vi.stubGlobal('IntersectionObserver', Observer)
  vi.stubGlobal('ResizeObserver', Observer)
  Object.defineProperty(HTMLMediaElement.prototype, 'play', { configurable: true, value: play })
  Object.defineProperty(HTMLMediaElement.prototype, 'pause', { configurable: true, value: pause })
  Object.defineProperty(HTMLMediaElement.prototype, 'load', { configurable: true, value: load })
})

afterEach(() => {
  cleanup()
  useHistoryViewerStore.getState().close()
  releaseAllSlots()
  play.mockClear()
  pause.mockClear()
  document.body.replaceChildren()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('HistoryModal playback', () => {
  it('mounts the record paused after the delay and never plays on open', async () => {
    useHistoryViewerStore.getState().open('a')

    render(modal(record('a')))

    await advance(AUTOPLAY_DELAY_MS)

    expect(isActive('modal-a')).toBe(true)
    expect(screen.getByRole('dialog').querySelector('video')).not.toBeNull()
    expect(play).not.toHaveBeenCalled()
  })

  it('plays after the user presses play', async () => {
    useHistoryViewerStore.getState().open('a')

    render(modal(record('a')))

    await advance(AUTOPLAY_DELAY_MS)
    clickPlay()

    expect(play).toHaveBeenCalled()
  })

  it('keeps the next record paused after a switch', async () => {
    useHistoryViewerStore.getState().open('a')

    const { rerender } = render(modal(record('a')))

    await advance(AUTOPLAY_DELAY_MS)
    clickPlay()
    play.mockClear()

    fireEvent.keyDown(document.body, { key: 'ArrowRight' })

    rerender(modal(record('b')))

    await advance(AUTOPLAY_DELAY_MS)

    expect(isActive('modal-b')).toBe(true)
    expect(isActive('modal-a')).toBe(false)
    expect(play).not.toHaveBeenCalled()
  })
})

describe('HistoryTile autoplay', () => {
  it('keeps the poster only until hover', () => {
    const { container } = render(
      <HistoryTile
        item={itemOf(record('tile'))}
        zoom={ZOOM_DEFAULT}
        onOpen={vi.fn()}
        mediaWidth={0}
      />,
    )

    expect(container.querySelector('video')).toBeNull()
    expect(play).not.toHaveBeenCalled()
  })
})
