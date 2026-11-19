// @vitest-environment jsdom
import { createRef } from 'react'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { SWRConfig } from 'swr'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { ModelInstallView } from '@/core/models/model-types'
import { DownloadDialog } from '@/features/models/download-dialog'
import { StorageSection } from '@/features/settings/storage-section'
import type * as ModelsApi from '@/lib/api/models'

const mocks = vi.hoisted(() => {
  return {
    list: vi.fn(),
    scan: vi.fn(),
    start: vi.fn(),
    cancel: vi.fn(),
    remove: vi.fn(),
  }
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

function makeModel(overrides: Partial<ModelInstallView> = {}): ModelInstallView {
  return {
    id: 'realesr-general-x4v3',
    toolRole: 'upscale',
    title: 'Real-ESRGAN x4 (general)',
    license: { id: 'BSD-3-Clause', url: 'https://example.com/license' },
    state: 'absent',
    bytesOnDisk: 0,
    totalBytes: 4_866_417,
    error: null,
    errorKind: null,
    ...overrides,
  }
}

function renderStorage(models: ModelInstallView[]) {
  mocks.list.mockResolvedValue(models)

  mocks.scan.mockResolvedValue({
    models: { files: 0, bytes: 0 },
    edits: { files: 0, bytes: 0 },
    caches: { files: 0, bytes: 0 },
    cacheEntries: [],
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

    expect(screen.getAllByRole('heading', { name: 'Download upscaler' }).length).toBeGreaterThan(0)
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

    expect(mocks.cancel).toHaveBeenCalledWith('realesr-general-x4v3')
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

describe('storage models', () => {
  it('starts a download from the row dialog', async () => {
    mocks.start.mockResolvedValue(makeModel({ state: 'downloading' }))
    renderStorage([makeModel()])

    fireEvent.click(await screen.findByRole('button', { name: 'Download' }))

    const dialog = await screen.findByRole('dialog')

    fireEvent.click(within(dialog).getByRole('button', { name: 'Download' }))

    await waitFor(() => {
      expect(mocks.start).toHaveBeenCalledWith('realesr-general-x4v3')
    })
  })

  it('deletes an installed model and refreshes the list', async () => {
    mocks.remove.mockResolvedValue(undefined)

    renderStorage([
      makeModel({
        id: 'rmbg-1.4',
        title: 'RMBG-1.4',
        toolRole: 'remove_background',
        state: 'installed',
        bytesOnDisk: 176_153_355,
        totalBytes: 176_153_355,
      }),
    ])

    fireEvent.click(await screen.findByRole('button', { name: 'Delete' }))

    await waitFor(() => {
      expect(mocks.remove).toHaveBeenCalledWith('rmbg-1.4')
    })

    await waitFor(() => {
      expect(mocks.list.mock.calls.length).toBeGreaterThan(1)
    })
  })
})
