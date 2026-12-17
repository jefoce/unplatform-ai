// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { HistoryModal } from '@/features/history/list/HistoryModal'
import { useHistoryVersionStore } from '@/features/shared/history-version-store'
import { useHistoryViewerStore } from '@/features/shared/history-viewer-store'

import type { GenerationRecord } from '../src/core/schemas/generation-record'
import { handleNoop, itemOf, Observer, record, releaseAllSlots } from './helpers/history'

vi.mock('@/lib/fetcher', () => {
  return {
    apiPost: vi.fn(),
    apiDelete: vi.fn(),
    apiPatch: vi.fn(),
    fetcher: vi.fn().mockResolvedValue([]),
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

function modal(selectedRecord: GenerationRecord, selectedId: string) {
  useHistoryViewerStore.getState().open(selectedId)

  return (
    <HistoryModal
      item={itemOf(selectedRecord)}
      viewOrder={[selectedId]}
      hasMore={false}
      isLoadingMore={false}
      onLoadMore={handleNoop}
    />
  )
}

beforeEach(() => {
  useHistoryViewerStore.getState().close()
  vi.stubGlobal('IntersectionObserver', Observer)
  vi.stubGlobal('ResizeObserver', Observer)

  Object.defineProperty(HTMLMediaElement.prototype, 'play', {
    configurable: true,
    value: vi.fn(() => {
      return Promise.resolve()
    }),
  })

  Object.defineProperty(HTMLMediaElement.prototype, 'pause', { configurable: true, value: vi.fn() })
})

afterEach(() => {
  cleanup()
  useHistoryViewerStore.getState().close()
  releaseAllSlots()
  document.body.replaceChildren()
  vi.unstubAllGlobals()
})

describe('HistoryModal close cleanup', () => {
  it('clears version state in idle time after the close frame', () => {
    const idleCallbacks: Array<IdleRequestCallback> = []

    vi.stubGlobal('requestIdleCallback', (callback: IdleRequestCallback) => {
      idleCallbacks.push(callback)

      return idleCallbacks.length
    })

    useHistoryVersionStore.getState().openVersion({ recordId: 'v', versionId: 'version-1' })

    render(modal(record('v'), 'v'))
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))

    expect(useHistoryViewerStore.getState().selectedId).toBeNull()
    expect(useHistoryVersionStore.getState().viewed).not.toBeNull()
    expect(idleCallbacks).toHaveLength(1)

    act(() => {
      for (const callback of idleCallbacks) {
        callback({
          didTimeout: false,
          timeRemaining: () => {
            return 0
          },
        })
      }
    })

    expect(useHistoryVersionStore.getState().viewed).toBeNull()
  })
})
