// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { HistoryGrid } from '@/features/history/list/HistoryGrid'
import { HistoryList } from '@/features/history/list/HistoryList'
import { MasonryGrid } from '@/features/history/list/MasonryGrid'
import { useSelectionStore } from '@/features/history/selection/selection-store'

import { handleNoop, items, Observer, record } from './helpers/history'
import { imageItemsOf } from './helpers/image-history'
import { required } from './helpers/required'

type ResizeCallback = (entries: ResizeObserverEntry[], observer: ResizeObserver) => void

class WidthObserver {
  static width = 800
  static callbacks = new Set<ResizeCallback>()

  readonly callback: ResizeCallback

  constructor(callback: ResizeCallback) {
    this.callback = callback
    WidthObserver.callbacks.add(callback)
  }

  static emit(width: number): void {
    for (const callback of WidthObserver.callbacks) {
      callback(
        [{ contentRect: { width } } as ResizeObserverEntry],
        undefined as unknown as ResizeObserver,
      )
    }
  }

  observe(): void {
    this.callback(
      [{ contentRect: { width: WidthObserver.width } } as ResizeObserverEntry],
      undefined as unknown as ResizeObserver,
    )
  }

  unobserve(): void {}

  disconnect(): void {
    WidthObserver.callbacks.delete(this.callback)
  }
}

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

function imgOf(container: HTMLElement, id: string): HTMLImageElement {
  return required(container.querySelector<HTMLImageElement>(`#history-item-${id} img`), `img ${id}`)
}

interface Captured {
  nodes: Map<string, HTMLImageElement>
  sources: Map<string, string | null>
}

function capture(container: HTMLElement, ids: string[]): Captured {
  const nodes = new Map<string, HTMLImageElement>()
  const sources = new Map<string, string | null>()

  for (const id of ids) {
    const image = imgOf(container, id)

    nodes.set(id, image)
    sources.set(id, image.getAttribute('src'))
  }

  return { nodes, sources }
}

function expectKept(container: HTMLElement, ids: string[], captured: Captured): void {
  for (const id of ids) {
    expect(imgOf(container, id)).toBe(captured.nodes.get(id))
    expect(imgOf(container, id).getAttribute('src')).toBe(captured.sources.get(id))
  }
}

function headItems(ids: string[]) {
  const first = ids.at(-1) ?? ''
  const ordered = [first, ...ids.slice(0, -1)]

  return items(
    ordered.map((id) => {
      return record(id, id === first ? { updatedAt: '2026-02-02T00:00:00.000Z' } : {})
    }),
  )
}

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', WidthObserver)
  vi.stubGlobal('IntersectionObserver', Observer)
  useSelectionStore.getState().clear()
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('feed move stability', () => {
  it('grid keeps unchanged cards mounted after a move', () => {
    const ids = ['a', 'b', 'c']

    const { container, rerender } = render(
      <HistoryGrid
        items={items(
          ids.map((id) => {
            return record(id)
          }),
        )}
        zoom={5}
        onOpen={handleNoop}
      />,
    )

    const captured = capture(container, ids)

    rerender(<HistoryGrid items={headItems(ids)} zoom={5} onOpen={handleNoop} />)

    expectKept(container, ids.slice(0, -1), captured)
  })

  it('list keeps unchanged cards mounted after a move', () => {
    const ids = ['a', 'b', 'c']

    const { container, rerender } = render(
      <HistoryList
        items={items(
          ids.map((id) => {
            return record(id)
          }),
        )}
      />,
    )

    const captured = capture(container, ids)

    rerender(<HistoryList items={headItems(ids)} />)

    expectKept(container, ids.slice(0, -1), captured)
  })

  it('masonry keeps unchanged image tiles mounted after a move', () => {
    const ids = ['a', 'b', 'c', 'd']
    const source = imageItemsOf(ids)

    const moved = [source[3], source[0], source[1], source[2]].filter((entry) => {
      return entry !== undefined
    })

    const { container, rerender } = render(
      <MasonryGrid items={source} zoom={5} onOpen={handleNoop} />,
    )

    const captured = capture(container, ids)

    rerender(<MasonryGrid items={moved} zoom={5} onOpen={handleNoop} />)

    expectKept(container, ids.slice(0, -1), captured)
  })

  it('masonry keeps unchanged cards mounted after a move', () => {
    const ids = ['a', 'b', 'c', 'd', 'e', 'f']

    const { container, rerender } = render(
      <MasonryGrid
        items={items(
          ids.map((id) => {
            return record(id)
          }),
        )}
        zoom={5}
        onOpen={handleNoop}
      />,
    )

    const captured = capture(container, ids)

    rerender(<MasonryGrid items={headItems(ids)} zoom={5} onOpen={handleNoop} />)

    expectKept(container, ids.slice(0, -1), captured)
  })
})
