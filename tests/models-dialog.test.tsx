// @vitest-environment jsdom
import { createRef } from 'react'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { SWRConfig } from 'swr'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { ModelInstallView, StorageScan } from '@/core/models/model-types'
import { DownloadDialog } from '@/features/models/DownloadDialog'
import { StorageSection } from '@/features/settings/StorageSection'
import type * as ModelsApi from '@/lib/api/models'
import type * as RemoteApi from '@/lib/api/remote'

const mocks = vi.hoisted(() => {
  return {
    list: vi.fn(),
    scan: vi.fn(),
    start: vi.fn(),
    cancel: vi.fn(),
    remove: vi.fn(),
    remote: vi.fn(),
    confirmAction: vi.fn(),
  }
})

vi.mock('@/ui/confirm', () => {
  return { confirmAction: mocks.confirmAction }
})

vi.mock('@/lib/api/models', async (importOriginal) => {
  const actual = await importOriginal<typeof ModelsApi>()

  return {
    ...actual,
    listBuiltinModels: mocks.list,
    listStorage: mocks.scan,
    startModelDownload: mocks.start,
    cancelModelDownload: mocks.cancel,
    deleteModel: mocks.remove,
  }
})

vi.mock('@/lib/api/remote', async (importOriginal) => {
  const actual = await importOriginal<typeof RemoteApi>()

  return {
    ...actual,
    useRemoteStatusData: mocks.remote,
  }
})

function makeModel(overrides: Partial<ModelInstallView> = {}): ModelInstallView {
  return {
    id: 'realesr-x4v3',
    toolRole: 'upscale',
    title: 'Real-ESRGAN x4 v3',
    tier: 'fast',
    floor: 2048,
    license: { id: 'BSD-3-Clause', url: 'https://example.com/license' },
    licenseNotice: null,
    state: 'absent',
    bytesOnDisk: 0,
    totalBytes: 4_866_417,
    error: null,
    errorKind: null,
    ...overrides,
  }
}

function renderStorage(models: ModelInstallView[], scan: Partial<StorageScan> = {}) {
  mocks.list.mockResolvedValue(models)

  mocks.scan.mockResolvedValue({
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
    ...scan,
  })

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
  mocks.start.mockReset()
  mocks.cancel.mockReset()
  mocks.remove.mockReset()
  mocks.remote.mockReset()
  mocks.confirmAction.mockReset()
})

describe('download dialog', () => {
  it('shows the model, size, license and both buttons', () => {
    render(
      <DownloadDialog
        model={makeModel()}
        isOpen
        onOpenChange={vi.fn()}
        onReady={vi.fn()}
        onStart={mocks.start}
        onCancel={mocks.cancel}
      />,
    )

    // The dialog names the pack and its tier, never the pack id.
    expect(
      screen.getAllByRole('heading', { name: 'Download Real-ESRGAN x4 v3' }).length,
    ).toBeGreaterThan(0)

    expect(screen.queryByText('realesr-x4v3')).toBeNull()
    expect(screen.getByText('4.6 MB')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'BSD-3-Clause' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Download' })).toBeTruthy()
  })

  it('shows progress while downloading and cancels the transfer', () => {
    render(
      <DownloadDialog
        model={makeModel({ state: 'downloading', bytesOnDisk: 2_433_208 })}
        isOpen
        onOpenChange={vi.fn()}
        onReady={vi.fn()}
        onStart={mocks.start}
        onCancel={mocks.cancel}
      />,
    )

    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('50')
    expect(screen.getByText('2.3 MB of 4.6 MB')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(mocks.cancel).toHaveBeenCalledWith('realesr-x4v3')
  })

  it('shows a plain no-space message with the free size', () => {
    render(
      <DownloadDialog
        model={makeModel({
          state: 'failed',
          error: 'Not enough disk space: 1073741824 bytes free, 9732834 bytes needed',
          errorKind: 'no-space',
        })}
        isOpen
        onOpenChange={vi.fn()}
        onReady={vi.fn()}
        onStart={mocks.start}
        onCancel={mocks.cancel}
      />,
    )

    expect(screen.getByRole('alert').textContent).toContain('Not enough disk space.')
    expect(screen.getByRole('alert').textContent).toContain('1 GB free')
    expect(screen.getByRole('button', { name: 'Download' })).toBeTruthy()
  })
})

describe('storage summary', () => {
  it('shows four cells without cloud storage, including engines', async () => {
    mocks.remote.mockReturnValue({ configured: false, mock: false, storedBytes: 0 })
    renderStorage([makeModel()], { engines: { files: 2, bytes: 4096 } })

    await waitFor(() => {
      expect(document.querySelectorAll('[data-storage-cell]').length).toBe(4)
    })

    expect(screen.getByText('Engines')).toBeTruthy()
    expect(screen.getByText('4 KB')).toBeTruthy()
  })

  it('shows five cells when cloud storage is configured', async () => {
    mocks.remote.mockReturnValue({ configured: true, mock: false, storedBytes: 4096 })
    renderStorage([makeModel()])

    await waitFor(() => {
      expect(document.querySelectorAll('[data-storage-cell]').length).toBe(5)
    })
  })

  it('shows how many edit stacks could not be read', async () => {
    mocks.remote.mockReturnValue({ configured: false, mock: false, storedBytes: 0 })
    renderStorage([makeModel()], { unreadableRecords: 2, unreadableEditStacks: 2 })

    expect(await screen.findByText('2 edit stacks could not be read')).toBeTruthy()
  })

  it('hides the unreadable record count when none failed', async () => {
    mocks.remote.mockReturnValue({ configured: false, mock: false, storedBytes: 0 })
    renderStorage([makeModel()], { unreadableRecords: 0 })

    await screen.findByText('Models')

    expect(screen.queryByText(/could not be read/)).toBeNull()
  })
})

describe('storage models', () => {
  it('starts a download from the row dialog', async () => {
    mocks.start.mockResolvedValue(makeModel({ state: 'downloading' }))
    renderStorage([makeModel()])

    fireEvent.click(await screen.findByRole('button', { name: 'Download' }))

    const dialog = await screen.findByRole('dialog')

    fireEvent.click(within(dialog).getByRole('button', { name: 'Download' }))

    await waitFor(() => {
      expect(mocks.start).toHaveBeenCalledWith('realesr-x4v3')
    })
  })

  it('updates an outdated model from the row dialog', async () => {
    mocks.start.mockResolvedValue(makeModel({ state: 'downloading', bytesOnDisk: 0 }))
    renderStorage([makeModel({ state: 'outdated', bytesOnDisk: 2_000_000 })])

    fireEvent.click(await screen.findByRole('button', { name: 'Update' }))

    const dialog = await screen.findByRole('dialog')

    expect(
      within(dialog).getAllByRole('heading', { name: 'Update Real-ESRGAN x4 v3' }).length,
    ).toBeGreaterThan(0)

    fireEvent.click(within(dialog).getByRole('button', { name: 'Update' }))

    await waitFor(() => {
      expect(mocks.start).toHaveBeenCalledWith('realesr-x4v3')
    })
  })

  it('asks before deleting an installed model and then refreshes the list', async () => {
    mocks.confirmAction.mockResolvedValue(true)
    mocks.remove.mockResolvedValue(undefined)

    renderStorage([
      makeModel({
        id: 'u2net',
        title: 'u2net',
        toolRole: 'remove_background',
        tier: 'fast',
        floor: 2048,
        state: 'installed',
        bytesOnDisk: 176_153_355,
        totalBytes: 176_153_355,
      }),
    ])

    fireEvent.click(await screen.findByRole('button', { name: 'Delete' }))

    await waitFor(() => {
      expect(mocks.confirmAction).toHaveBeenCalledTimes(1)
    })

    await waitFor(() => {
      expect(mocks.remove).toHaveBeenCalledWith('u2net')
    })

    await waitFor(() => {
      expect(mocks.list.mock.calls.length).toBeGreaterThan(1)
    })
  })

  it('keeps an installed model when the confirm is cancelled', async () => {
    mocks.confirmAction.mockResolvedValue(false)

    renderStorage([
      makeModel({
        id: 'u2net',
        title: 'u2net',
        state: 'installed',
        bytesOnDisk: 176_153_355,
        totalBytes: 176_153_355,
      }),
    ])

    fireEvent.click(await screen.findByRole('button', { name: 'Delete' }))

    await waitFor(() => {
      expect(mocks.confirmAction).toHaveBeenCalledTimes(1)
    })

    expect(mocks.remove).not.toHaveBeenCalled()
  })
})
