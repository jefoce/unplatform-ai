// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { SWRConfig } from 'swr'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { EditStack, EditVersion } from '../src/core/schemas/edit-stack'
import { HistoryRow } from '../src/features/history/list/HistoryRow'
import { useHistoryVersionStore } from '../src/features/shared/history-version-store'
import { getEditStack } from '../src/lib/api/edits'
import { videoItem } from '../src/lib/feed/output-items'
import { handleNoop, record, releaseAllSlots } from './helpers/history'

vi.mock('../src/lib/api/edits')

vi.mock('@/lib/api/tools', async () => {
  const actual = await vi.importActual('@/lib/api/tools')

  return { ...actual, listTools: vi.fn().mockResolvedValue([]) }
})

vi.mock('../src/lib/fetcher')
vi.mock('../src/lib/platform')

const RECORD_ID = 'row-version'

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
  vi.stubGlobal('ResizeObserver', Observer)
  vi.stubGlobal('IntersectionObserver', Observer)
  useHistoryVersionStore.getState().clear()
})

afterEach(() => {
  cleanup()
  releaseAllSlots()
  useHistoryVersionStore.getState().clear()
  vi.unstubAllGlobals()
})

describe('list row version player', () => {
  it('plays the clicked version and ignores hover', async () => {
    const { container } = renderRow()

    fireEvent.click(screen.getByRole('button', { name: 'Play video' }))

    const second = await screen.findByRole('button', { name: 'View V2 · Edit 2' })

    fireEvent.click(second)

    await waitFor(() => {
      expect(container.querySelector('video')?.getAttribute('src')).toContain(
        `/api/media/edits/${RECORD_ID}/v2`,
      )
    })

    const third = screen.getByRole('button', { name: 'View V3 · Edit 3' })

    fireEvent.mouseEnter(third)

    expect(useHistoryVersionStore.getState().hovered).toBeNull()

    expect(container.querySelector('video')?.getAttribute('src')).toContain(
      `/api/media/edits/${RECORD_ID}/v2`,
    )
  })
})
