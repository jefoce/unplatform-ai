// @vitest-environment jsdom
import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { LazyVideo } from '@/features/player/LazyVideo'
import { useHistoryVersionStore } from '@/features/shared/history-version-store'
import { useHistoryViewerStore } from '@/features/shared/history-viewer-store'
import { closeViewers } from '@/features/viewers/close-viewers'

class Observer {
  observe() {}
  disconnect() {}
}

const play = vi.fn(() => {
  return Promise.resolve()
})

const pause = vi.fn()
const load = vi.fn()

beforeEach(() => {
  vi.stubGlobal('IntersectionObserver', Observer)
  vi.stubGlobal('ResizeObserver', Observer)
  Object.defineProperty(HTMLMediaElement.prototype, 'play', { configurable: true, value: play })
  Object.defineProperty(HTMLMediaElement.prototype, 'pause', { configurable: true, value: pause })
  Object.defineProperty(HTMLMediaElement.prototype, 'load', { configurable: true, value: load })
})

afterEach(() => {
  cleanup()
  useHistoryViewerStore.getState().close()
  useHistoryVersionStore.getState().clear()
  vi.unstubAllGlobals()
  load.mockClear()
})

describe('video tool opening performance', () => {
  it('does not force a synchronous load when the player unmounts', () => {
    const { getByLabelText, unmount } = render(
      <LazyVideo id="tool-video" src="/v.mp4" poster="/v.jpg" />,
    )

    fireEvent.click(getByLabelText('Play video'))
    expect(document.querySelector('video')).not.toBeNull()

    unmount()

    expect(load).not.toHaveBeenCalled()
  })

  it('clears viewer version state in idle time when closing viewers', () => {
    const idleCallbacks: Array<IdleRequestCallback> = []

    vi.stubGlobal('requestIdleCallback', (callback: IdleRequestCallback) => {
      idleCallbacks.push(callback)

      return idleCallbacks.length
    })

    useHistoryViewerStore.getState().open('record-video')
    useHistoryVersionStore.getState().openVersion({ recordId: 'record-video', versionId: 'v2' })

    closeViewers()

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
