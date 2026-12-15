import { describe, expect, it } from 'vitest'

import type { GenerationListResult } from '../src/core/api/video'
import type { GenerationRecord } from '../src/core/schemas/generation-record'
import { patchPage, patchPages, pollChangesPages } from '../src/features/history/list/history-pages'
import { storedRecord } from './helpers/stored-record'

function running(percent: number, updatedAt: string): GenerationRecord {
  return storedRecord('run', {
    status: 'in_progress',
    updatedAt,
    progress: { percent, queuePosition: null, waitingOn: null },
  })
}

function pageOf(items: GenerationRecord[]): GenerationListResult {
  return { items, nextCursor: null, activeCount: 1 }
}

describe('patchPage', () => {
  it('keeps the page when a record only advanced its progress', () => {
    const page = pageOf([running(10, '2026-01-01T00:00:10.000Z')])
    const polled = running(42, '2026-01-01T00:00:11.000Z')
    const byId = new Map([[polled.id, polled]])

    expect(patchPage({ page, byId, activeCount: 1, epoch: 0 })).toBe(page)
  })

  it('replaces the record when its status changed', () => {
    const page = pageOf([running(10, '2026-01-01T00:00:10.000Z')])

    const polled = storedRecord('run', {
      status: 'completed',
      updatedAt: '2026-01-01T00:00:11.000Z',
      progress: { percent: 100, queuePosition: null, waitingOn: null },
    })

    const byId = new Map([[polled.id, polled]])

    const result = patchPage({ page, byId, activeCount: 1, epoch: 0 })

    expect(result).not.toBe(page)
    expect(result.items[0]?.status).toBe('completed')
  })
})

describe('patchPages', () => {
  it('returns the same pages array when only progress advanced', () => {
    const pages = [pageOf([running(10, '2026-01-01T00:00:10.000Z')])]
    const polled = running(42, '2026-01-01T00:00:11.000Z')
    const byId = new Map([[polled.id, polled]])

    expect(patchPages({ pages, byId, activeCount: 1, epoch: 0 })).toBe(pages)
  })

  it('returns new pages when a record status changed', () => {
    const pages = [pageOf([running(10, '2026-01-01T00:00:10.000Z')])]

    const polled = storedRecord('run', {
      status: 'failed',
      updatedAt: '2026-01-01T00:00:11.000Z',
    })

    const byId = new Map([[polled.id, polled]])

    expect(patchPages({ pages, byId, activeCount: 1, epoch: 0 })).not.toBe(pages)
  })

  it('returns new pages with the queue position when the queue advanced', () => {
    const pages = [pageOf([running(10, '2026-01-01T00:00:10.000Z')])]

    const polled = storedRecord('run', {
      status: 'in_progress',
      updatedAt: '2026-01-01T00:00:11.000Z',
      progress: { percent: 10, queuePosition: 3, waitingOn: null },
    })

    const byId = new Map([[polled.id, polled]])
    const result = patchPages({ pages, byId, activeCount: 1, epoch: 0 })

    expect(result).not.toBe(pages)
    expect(result?.[0]?.items[0]?.progress?.queuePosition).toBe(3)
  })

  it('keeps the pages array when only submit progress advanced', () => {
    const submit = { stage: 'uploading' as const, progress: 10 }
    const page = pageOf([storedRecord('run', { status: 'submitting', submit })])
    const pages = [page]

    const polled = storedRecord('run', {
      status: 'submitting',
      updatedAt: '2026-01-01T00:00:11.000Z',
      submit: { stage: 'uploading', progress: 70 },
    })

    const byId = new Map([[polled.id, polled]])

    expect(patchPages({ pages, byId, activeCount: 1, epoch: 0 })).toBe(pages)
  })
})

describe('pollChangesPages', () => {
  it('skips mutate when only progress advanced', () => {
    const local = running(10, '2026-01-01T00:00:10.000Z')
    const polled = running(42, '2026-01-01T00:00:11.000Z')

    expect(
      pollChangesPages({
        records: [local],
        items: [polled],
        activeCount: 1,
        currentActiveCount: 1,
        epoch: 0,
      }),
    ).toBe(false)
  })

  it('requests mutate when a status or active count changed', () => {
    const local = running(10, '2026-01-01T00:00:10.000Z')

    const completed = storedRecord('run', {
      status: 'completed',
      updatedAt: '2026-01-01T00:00:11.000Z',
    })

    expect(
      pollChangesPages({
        records: [local],
        items: [completed],
        activeCount: 0,
        currentActiveCount: 1,
        epoch: 0,
      }),
    ).toBe(true)
  })

  it('requests mutate for an id that is not loaded yet', () => {
    expect(
      pollChangesPages({
        records: [],
        items: [running(10, '2026-01-01T00:00:10.000Z')],
        activeCount: 1,
        currentActiveCount: 1,
        epoch: 0,
      }),
    ).toBe(true)
  })
})
