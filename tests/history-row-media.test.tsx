// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import { SWRConfig } from 'swr'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { EditStack, EditVersion } from '../src/core/schemas/edit-stack'
import { versionStripMaxHeight } from '../src/features/history/details/version-strip'
import { HistoryRow } from '../src/features/history/list/HistoryRow'
import { useHistoryVersionStore } from '../src/features/shared/history-version-store'
import { getEditStack } from '../src/lib/api/edits'
import { videoItem } from '../src/lib/feed/output-items'
import { record, releaseAllSlots } from './helpers/history'

vi.mock('../src/lib/api/edits')

vi.mock('@/lib/api/tools', async () => {
  const actual = await vi.importActual('@/lib/api/tools')

  return { ...actual, listTools: vi.fn().mockResolvedValue([]) }
})

vi.mock('../src/lib/fetcher')
vi.mock('../src/lib/platform')

const RECORD_ID = 'row-media'

const callbacks: ResizeObserverCallback[] = []

class MeasuredObserver {
  constructor(callback: ResizeObserverCallback) {
    callbacks.push(callback)
  }

  observe() {}

  unobserve() {}

  disconnect() {}
}

class Observer {
  observe() {}
  unobserve() {}
  disconnect() {}
}

function version(id: string, parentId: string | null, label: string): EditVersion {
  return {
    id,
    parentId,
    toolId: 'upscale',
    file: `edits/${RECORD_ID}/${id}.mp4`,
    width: 1920,
    height: 1080,
    hasAlpha: false,
    label,
    createdAt: '2026-01-01T00:00:00.000Z',
    status: 'completed',
  }
}

const VERSIONS: EditVersion[] = Array.from({ length: 8 }, (_value, index) => {
  const id = `v${String(index + 1)}`
  const parentId = index === 0 ? null : `v${String(index)}`

  return version(id, parentId, `Edit ${String(index + 1)}`)
})

const STACK: EditStack = {
  recordId: RECORD_ID,
  coverId: 'v1',
  versions: VERSIONS,
}

function rowItem() {
  const base = record(RECORD_ID)

  return videoItem({ ...base, edits: { count: VERSIONS.length, coverId: 'v1' } })
}

function renderRow() {
  return render(
    <SWRConfig
      value={{
        provider: () => {
          return new Map()
        },
      }}
    >
      <HistoryRow item={rowItem()} />
    </SWRConfig>,
  )
}

beforeEach(() => {
  vi.mocked(getEditStack).mockResolvedValue(STACK)
  vi.stubGlobal('ResizeObserver', MeasuredObserver)
  vi.stubGlobal('IntersectionObserver', Observer)
  callbacks.length = 0
  useHistoryVersionStore.getState().clear()
})

afterEach(() => {
  cleanup()
  releaseAllSlots()
  useHistoryVersionStore.getState().clear()
  vi.unstubAllGlobals()
})

describe('list row version strip', () => {
  it('caps the strip at two rows and scrolls inside', async () => {
    const { container } = renderRow()

    await screen.findByText('V2 · Edit 2')

    act(() => {
      for (const callback of callbacks) {
        callback(
          [
            {
              contentRect: { width: 640, height: 360 } as DOMRectReadOnly,
            } as ResizeObserverEntry,
          ],
          {} as ResizeObserver,
        )
      }
    })

    const row = container.firstElementChild as HTMLElement
    const list = container.querySelector('[data-edit-strip] ul')

    await waitFor(() => {
      expect(row.style.height).toBe('360px')
    })

    expect((list as HTMLElement).style.maxHeight).toBe(`${String(versionStripMaxHeight(360))}px`)
    expect((list as HTMLElement).className).toContain('overflow-y-auto')
  })
})
