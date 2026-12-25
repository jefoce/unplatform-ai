// @vitest-environment jsdom
import { cleanup, render, renderHook, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { EnginePacksResponse } from '@/core/engines/engine-types'
import type { MlxModelView, MlxStatusResponse } from '@/core/mlx/installed-model'
import { JobRow } from '@/features/history/list/JobRow'
import { buildJobEntries } from '@/features/history/list/jobs-model'
import {
  mlxTransfers,
  packTransfers,
  type Transfer,
  updateTransfers,
} from '@/features/models/transfers'
import { useMlxOutcomes } from '@/features/models/use-mlx-outcomes'

const { toast, refreshCatalog } = vi.hoisted(() => {
  return { toast: { success: vi.fn(), error: vi.fn() }, refreshCatalog: vi.fn() }
})

vi.mock('sonner', () => {
  return { toast }
})

vi.mock('@/lib/api/catalog', () => {
  return { refreshCatalog }
})

function model(id: string, overrides: Partial<MlxModelView>): MlxModelView {
  return {
    id,
    name: id,
    state: 'downloading',
    bytesDone: 500,
    bytesTotal: 1000,
    error: null,
    ...overrides,
  } as MlxModelView
}

function status(models: MlxModelView[], engine = 'installed'): MlxStatusResponse {
  return {
    engine: { state: engine },
    models,
    spareBytes: {},
    memoryLimitBytes: 1,
    memoryMaxBytes: 1,
  } as MlxStatusResponse
}

function entriesOf(transfers: Transfer[]) {
  return buildJobEntries({
    sources: { videoRecords: [], imageRecords: [], toolRuns: [], downloads: [], transfers },
  })
}

function doNothing(): void {}

beforeEach(() => {
  toast.success.mockReset()
  toast.error.mockReset()
  refreshCatalog.mockReset()
})

afterEach(cleanup)

describe('downloads in Jobs', () => {
  it('lists Mac models and LoRAs, with the waiting ones in their order', () => {
    const entries = entriesOf(
      mlxTransfers(
        status([
          model('h3', {}),
          model('lora-a', { state: 'queued', bytesDone: 0 }),
          model('lora-b', { state: 'queued', bytesDone: 0 }),
          model('done', { state: 'installed' }),
          model('paused', { state: 'paused' }),
        ]),
      ),
    )

    expect(
      entries.map((entry) => {
        return [entry.title, entry.category, entry.group, entry.progress, entry.queuePosition]
      }),
    ).toEqual([
      ['h3', 'downloads', 'running', 50, null],
      ['lora-a', 'downloads', 'waiting', 0, 1],
      ['lora-b', 'downloads', 'waiting', 0, 2],
    ])
  })

  it('lists the Mac engine, engine packs of other systems, and an app update', () => {
    const packs = {
      packs: [
        { id: 'cuda', name: 'CUDA', state: 'downloading', bytesOnDisk: 1, totalBytes: 4 },
        { id: 'old', name: 'Old', state: 'installed', bytesOnDisk: 4, totalBytes: 4 },
      ],
    } as unknown as EnginePacksResponse

    const entries = entriesOf([
      ...updateTransfers({ status: 'downloading', downloaded: 3, total: 4 }),
      ...packTransfers(packs),
      ...mlxTransfers(status([], 'installing')),
    ])

    expect(
      entries.map((entry) => {
        return [entry.title, entry.progress, entry.cancel?.kind ?? null]
      }),
    ).toEqual([
      ['App update', 75, null],
      ['CUDA', 25, 'transfer'],
      ['Apple Silicon (MLX) engine', null, null],
    ])

    expect(updateTransfers({ status: 'available', downloaded: 0, total: null })).toEqual([])
  })

  it('pauses an MLX download and says so', () => {
    const [entry] = entriesOf(mlxTransfers(status([model('h3', { bytesDone: 1000 })])))

    if (entry) {
      render(
        <ul>
          <JobRow entry={entry} onOpen={doNothing} onCancel={doNothing} onRetry={doNothing} />
        </ul>,
      )
    }

    expect(screen.getByLabelText('Pause h3')).toBeTruthy()
    expect(screen.getByText('Checking the files')).toBeTruthy()
  })
})

describe('the end of a download', () => {
  it('is announced once, and refreshes the model picker', () => {
    const { rerender } = renderHook(useMlxOutcomes, {
      initialProps: status([
        model('h3', {}),
        model('bad', {}),
        model('old', { state: 'installed' }),
      ]),
    })

    expect(toast.success).not.toHaveBeenCalled()

    const ended = status([
      model('h3', { state: 'installed' }),
      model('bad', { state: 'failed', error: 'No access' }),
      model('old', { state: 'installed' }),
    ])

    rerender(ended)
    rerender({ ...ended })

    expect(toast.success.mock.calls).toEqual([['h3 is ready']])
    expect(toast.error.mock.calls).toEqual([['bad did not download', { description: 'No access' }]])
    expect(refreshCatalog).toHaveBeenCalledTimes(1)
  })
})

describe('a timeline export in Jobs', () => {
  const job = { title: 'Trip', percent: 40, onCancel: doNothing, onSave: doNothing }

  function entryOf(percent: number | null) {
    const [entry] = buildJobEntries({
      sources: {
        videoRecords: [],
        imageRecords: [],
        toolRuns: [],
        downloads: [],
        timelineExport: { ...job, percent },
      },
    })

    return entry
  }

  it('shows its progress and can be stopped', () => {
    expect(entryOf(40)).toMatchObject({
      group: 'running',
      progress: 40,
      cancel: { kind: 'timeline' },
      retry: null,
    })
  })

  it('offers to save a finished file', () => {
    const entry = entryOf(null)

    if (entry) {
      render(
        <ul>
          <JobRow entry={entry} onOpen={doNothing} onCancel={doNothing} onRetry={doNothing} />
        </ul>,
      )
    }

    expect(entry?.queuePosition).toBeNull()
    expect(screen.getByLabelText('Save Trip')).toBeTruthy()
    expect(screen.getByLabelText('Dismiss Trip')).toBeTruthy()
  })
})
