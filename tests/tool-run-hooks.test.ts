// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { ToolCreateBody } from '@/core/api/tools'
import type { ToolRecord } from '@/core/schemas/tool-record'
import type { ToolKind } from '@/core/tools/tool-kind'
import { runEntries, runMeta, useToolRunStore } from '@/features/tools/tool-run'
import {
  useActiveToolRunFor,
  useActiveToolRunsFor,
  useSelectedToolRunFor,
  useToolRunById,
} from '@/features/tools/tool-run-hooks'
import { useToolRunKindState } from '@/features/tools/tool-run-status'

vi.mock('@/lib/api/tools', () => {
  return { cancelTool: vi.fn(), createTool: vi.fn(), getTool: vi.fn() }
})

vi.mock('@/lib/history-feed-refresh', () => {
  return { refreshHistoryFeeds: vi.fn(async () => {}) }
})

vi.mock('@/lib/image-feed-refresh', () => {
  return { refreshImages: vi.fn(async () => {}) }
})

vi.mock('@/lib/api/edits', () => {
  return { getEditStack: vi.fn() }
})

vi.mock('swr', () => {
  return { mutate: vi.fn(async () => {}) }
})

function toolRecord(status: ToolRecord['status']): ToolRecord {
  const now = new Date().toISOString()

  return {
    id: 'run-one',
    createdAt: now,
    updatedAt: now,
    role: 'upscale',
    engine: 'builtin',
    source: { recordKind: 'image', recordId: 'record-one', outputId: 'output-one' },
    fromVersionId: null,
    inputs: { scale: 2 },
    outputs: [],
    status,
    cost: { currency: 'USD', estimatedUsd: 0, actualUsd: null, priceSource: 'mock' },
  }
}

function body(): ToolCreateBody {
  return {
    role: 'upscale',
    engine: 'builtin',
    source: { recordKind: 'image', recordId: 'record-one', outputId: 'output-one' },
    fromVersionId: null,
    inputs: { scale: 2, modelId: 'realesrgan' },
  }
}

interface SeedNamedRunParams {
  id: string
  recordId: string
  kind: ToolKind
  entry: { record: ToolRecord | null; error: Error | null; isDone: boolean }
}

function seedNamedRun(params: SeedNamedRunParams): void {
  const { id, recordId, kind, entry } = params

  runMeta.set(id, {
    recordId,
    itemId: 'output-one',
    kind,
    label: 'Upscale',
    body: body(),
  })

  runEntries.set(id, entry)
}

beforeEach(() => {
  runEntries.clear()
  runMeta.clear()
})

function runningRun(
  id: string,
  progress: number,
): { record: ToolRecord; error: null; isDone: false } {
  return { record: { ...toolRecord('running'), id, progress }, error: null, isDone: false }
}

describe('record-scoped tool run hooks', () => {
  it('keeps the active run when another record changes', () => {
    seedNamedRun({
      id: 'run-one',
      recordId: 'record-one',
      kind: 'upscale',
      entry: runningRun('run-one', 5),
    })

    seedNamedRun({
      id: 'run-two',
      recordId: 'record-two',
      kind: 'upscale',
      entry: runningRun('run-two', 5),
    })

    let renders = 0

    const { result } = renderHook(() => {
      renders += 1

      return useActiveToolRunFor('record-one')
    })

    expect(result.current?.id).toBe('run-one')

    act(() => {
      useToolRunStore.getState().update('run-two', runningRun('run-two', 20))
    })

    expect(renders).toBe(1)

    act(() => {
      useToolRunStore.getState().update('run-one', runningRun('run-one', 40))
    })

    expect(renders).toBe(2)
    expect(result.current?.progress).toBe(40)
  })

  it('keeps the active run list when another record changes', () => {
    seedNamedRun({
      id: 'run-one',
      recordId: 'record-one',
      kind: 'upscale',
      entry: runningRun('run-one', 5),
    })

    seedNamedRun({
      id: 'run-two',
      recordId: 'record-two',
      kind: 'upscale',
      entry: runningRun('run-two', 5),
    })

    let renders = 0

    const { result } = renderHook(() => {
      renders += 1

      return useActiveToolRunsFor('record-one')
    })

    expect(
      result.current.map((view) => {
        return view.id
      }),
    ).toEqual(['run-one'])

    act(() => {
      useToolRunStore.getState().update('run-two', runningRun('run-two', 20))
    })

    expect(renders).toBe(1)
  })
})

describe('record-scoped tool run lookup hooks', () => {
  it('updates the selected run for its own record', () => {
    seedNamedRun({
      id: 'run-one',
      recordId: 'record-one',
      kind: 'upscale',
      entry: runningRun('run-one', 5),
    })

    let renders = 0

    const { result } = renderHook(() => {
      renders += 1

      return useSelectedToolRunFor('record-one', {
        recordId: 'record-one',
        versionId: 'run-one',
      })
    })

    expect(result.current?.id).toBe('run-one')

    act(() => {
      useToolRunStore.getState().update('run-one', runningRun('run-one', 30))
    })

    expect(renders).toBe(2)
    expect(result.current?.progress).toBe(30)
  })

  it('updates one placeholder run by id', () => {
    seedNamedRun({
      id: 'run-one',
      recordId: 'record-one',
      kind: 'upscale',
      entry: runningRun('run-one', 5),
    })

    let renders = 0

    const { result } = renderHook(() => {
      renders += 1

      return useToolRunById('run-one')
    })

    act(() => {
      useToolRunStore.getState().update('run-one', runningRun('run-one', 55))
    })

    expect(renders).toBe(2)
    expect(result.current?.progress).toBe(55)
  })
})

describe('tool run kind state', () => {
  it('skips renders when another kind changes', () => {
    seedNamedRun({
      id: 'run-one',
      recordId: 'record-one',
      kind: 'upscale',
      entry: runningRun('run-one', 5),
    })

    let renders = 0

    const { result } = renderHook(() => {
      renders += 1

      return useToolRunKindState('upscale')
    })

    act(() => {
      useToolRunStore.getState().update('run-one', runningRun('run-one', 25))
    })

    expect(renders).toBe(2)
    expect(result.current.progress).toBe(25)

    seedNamedRun({
      id: 'run-other-kind',
      recordId: 'record-two',
      kind: 'remove_background',
      entry: runningRun('run-other-kind', 5),
    })

    act(() => {
      useToolRunStore.getState().bump()
    })

    expect(renders).toBe(2)
  })
})
