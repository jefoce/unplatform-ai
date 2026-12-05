// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { SWRConfig } from 'swr'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { EditStack, EditVersion } from '../src/core/schemas/edit-stack'
import { VERSION_STRIP_MIN_HEIGHT } from '../src/features/history/details/version-strip'
import { HistoryRow } from '../src/features/history/list/HistoryRow'
import { useHistoryVersionStore } from '../src/features/shared/history-version-store'
import { getEditStack } from '../src/lib/api/edits'
import { videoItem } from '../src/lib/feed/output-items'
import { registerDropTarget } from '../src/ui/pointer-drag-controller'
import { handleNoop, record, releaseAllSlots } from './helpers/history'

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
      <HistoryRow item={rowItem()} onMeasuredHeight={handleNoop} />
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
  it('grows the strip to the leftover height and scrolls inside', async () => {
    const { container } = renderRow()

    await screen.findByText('V2 · Edit 2')

    const row = container.firstElementChild as HTMLElement
    const list = container.querySelector('[data-edit-strip] ul') as HTMLElement

    expect(row.style.height).toBe('100%')
    expect(list.style.minHeight).toBe(`${String(VERSION_STRIP_MIN_HEIGHT)}px`)
    expect(list.className).toContain('overflow-y-auto')

    Object.defineProperty(list, 'scrollHeight', { configurable: true, value: 400 })
    Object.defineProperty(list, 'clientHeight', { configurable: true, value: 100 })

    act(() => {
      list.dispatchEvent(new Event('scroll'))
    })

    expect(container.querySelector('[data-version-fade]')).not.toBeNull()
  })

  it('shows no fade when the rows fit', async () => {
    const { container } = renderRow()

    await screen.findByText('V2 · Edit 2')

    const list = container.querySelector('[data-edit-strip] ul') as HTMLElement

    Object.defineProperty(list, 'scrollHeight', { configurable: true, value: 76 })
    Object.defineProperty(list, 'clientHeight', { configurable: true, value: 76 })

    act(() => {
      list.dispatchEvent(new Event('scroll'))
    })

    expect(container.querySelector('[data-version-fade]')).toBeNull()
  })
})

describe('list row reference drag', () => {
  it('drags the viewed version from a handle above the player', async () => {
    const { container } = renderRow()

    await screen.findByText('V2 · Edit 2')

    act(() => {
      useHistoryVersionStore.getState().openVersion({ recordId: RECORD_ID, versionId: 'v3' })
    })

    const handle = container.querySelector('[data-drag-handle]')

    expect(handle).not.toBeNull()
    expect((handle as HTMLElement).className).toContain('z-30')

    const target = document.createElement('div')
    const drops: unknown[] = []

    const unregister = registerDropTarget({
      el: target,
      accepts: () => {
        return true
      },
      onDrop: (payload) => {
        drops.push(payload)
      },
    })

    const original = document.elementFromPoint

    document.elementFromPoint = () => {
      return target
    }

    try {
      fireEvent.pointerDown(handle as HTMLElement, {
        button: 0,
        pointerId: 1,
        clientX: 10,
        clientY: 10,
      })

      fireEvent.pointerMove(window, { pointerId: 1, clientX: 60, clientY: 60 })

      expect(document.querySelector('[data-pointer-drag-ghost]')).not.toBeNull()

      fireEvent.pointerUp(window, { pointerId: 1, clientX: 60, clientY: 60 })
    } finally {
      unregister()
      document.elementFromPoint = original
    }

    expect(drops[0]).toMatchObject({ kind: 'record', versionId: 'v3' })
  })
})
