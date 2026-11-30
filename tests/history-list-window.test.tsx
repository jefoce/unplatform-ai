// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { HistoryList } from '@/features/history/list/HistoryList'
import { useSelectionStore } from '@/features/history/selection/selection-store'

import { items, Observer, record } from './helpers/history'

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

beforeEach(() => {
  vi.stubGlobal('IntersectionObserver', Observer)
  vi.stubGlobal('ResizeObserver', Observer)
  useSelectionStore.getState().clear()
})

afterEach(() => {
  cleanup()
  useSelectionStore.getState().clear()
  vi.unstubAllGlobals()
})

describe('history list window', () => {
  it('mounts only the rows near the viewport and reserves the full height', () => {
    const records = Array.from({ length: 30 }, (_value, index) => {
      return record(`list-${String(index)}`)
    })

    const { container } = render(<HistoryList items={items(records)} />)
    const mounted = container.querySelectorAll('[id^="history-item-"]')
    const root = container.firstElementChild as HTMLElement

    expect(mounted.length).toBeLessThan(records.length)
    expect(root.style.height).toBe('9120px')
  })
})
