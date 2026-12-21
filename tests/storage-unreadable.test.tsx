// @vitest-environment jsdom
import { createRef } from 'react'
import { cleanup, render, screen } from '@testing-library/react'
import { SWRConfig } from 'swr'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { StorageScan } from '@/core/models/model-types'
import { StorageSection } from '@/features/settings/StorageSection'
import type * as ModelsApi from '@/lib/api/models'
import type * as RemoteApi from '@/lib/api/remote'

const mocks = vi.hoisted(() => {
  return {
    list: vi.fn(),
    scan: vi.fn(),
    remote: vi.fn(),
  }
})

vi.mock('@/lib/api/models', async (importOriginal) => {
  const actual = await importOriginal<typeof ModelsApi>()

  return {
    ...actual,
    listBuiltinModels: mocks.list,
    listStorage: mocks.scan,
  }
})

vi.mock('@/lib/api/remote', async (importOriginal) => {
  const actual = await importOriginal<typeof RemoteApi>()

  return {
    ...actual,
    useRemoteStatusData: mocks.remote,
  }
})

const BASE_SCAN: StorageScan = {
  models: { files: 0, bytes: 0 },
  edits: { files: 0, bytes: 0 },
  caches: { files: 0, bytes: 0 },
  engines: { files: 0, bytes: 0 },
  cacheEntries: [],
  unreadableRecords: 0,
  unreadableImages: 0,
  unreadableVideos: 0,
  unreadableTools: 0,
  unreadableUploads: 0,
  unreadableEditStacks: 0,
}

function renderStorage(scan: Partial<StorageScan> = {}) {
  mocks.list.mockResolvedValue([])
  mocks.remote.mockReturnValue({ configured: false, mock: false, storedBytes: 0 })
  mocks.scan.mockResolvedValue({ ...BASE_SCAN, ...scan })

  return render(
    <SWRConfig
      value={{
        provider: () => {
          return new Map()
        },
        dedupingInterval: 0,
      }}
    >
      <StorageSection sectionRef={createRef<HTMLElement>()} />
    </SWRConfig>,
  )
}

afterEach(() => {
  cleanup()
  document.body.replaceChildren()
  mocks.list.mockReset()
  mocks.scan.mockReset()
  mocks.remote.mockReset()
})

describe('storage unreadable records', () => {
  it('names one kind with its count', async () => {
    renderStorage({ unreadableRecords: 3, unreadableImages: 3 })

    expect(await screen.findByText('3 images could not be read')).toBeTruthy()
  })

  it('uses the singular for one unreadable record', async () => {
    renderStorage({ unreadableRecords: 1, unreadableImages: 1 })

    expect(await screen.findByText('1 image could not be read')).toBeTruthy()
  })

  it('names every kind when multiple kinds could not be read', async () => {
    renderStorage({
      unreadableRecords: 5,
      unreadableImages: 1,
      unreadableVideos: 2,
      unreadableTools: 1,
      unreadableUploads: 1,
    })

    expect(
      await screen.findByText('1 image, 2 videos, 1 tool, and 1 upload could not be read'),
    ).toBeTruthy()
  })

  it('hides the unreadable line when none failed', async () => {
    renderStorage()

    await screen.findByText('Models')

    expect(screen.queryByText(/could not be read/)).toBeNull()
  })
})
