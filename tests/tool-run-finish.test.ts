import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { ToolRecord } from '@/core/schemas/tool-record'
import { useHistoryVersionStore } from '@/features/shared/history-version-store'
import { useHistoryViewerStore } from '@/features/shared/history-viewer-store'
import { runEntries, runMeta } from '@/features/tools/tool-run'
import { finishToolRun } from '@/features/tools/tool-run-finish'
import { getEditStack } from '@/lib/api/edits'

vi.mock('@/lib/api/edits', () => {
  return { getEditStack: vi.fn() }
})

function completedRecord(): ToolRecord {
  const now = new Date().toISOString()

  return {
    id: 'tool-one',
    createdAt: now,
    updatedAt: now,
    role: 'upscale',
    engine: 'builtin',
    source: { recordKind: 'image', recordId: 'record-one', outputId: 'output-one' },
    inputs: { scale: 2 },
    status: 'completed',
    cost: { currency: 'USD', estimatedUsd: 0, actualUsd: 0, priceSource: 'mock' },
    outputs: [],
  }
}

function runningRecord(): ToolRecord {
  return { ...completedRecord(), id: 'run-two', status: 'running' }
}

beforeEach(() => {
  useHistoryVersionStore.getState().clear()
  useHistoryViewerStore.setState({ selectedId: null })
  runEntries.clear()
  runMeta.clear()

  vi.mocked(getEditStack).mockResolvedValue({
    recordId: 'record-one',
    coverId: 'cover-before',
    versions: [
      {
        id: 'version-new',
        parentId: null,
        toolId: 'tool-one',
        file: 'edits/record-one/version-new.png',
        width: 1024,
        height: 1024,
        hasAlpha: false,
        label: 'Upscale 2x',
        createdAt: '2026-01-01T00:00:00.000Z',
        status: 'completed',
      },
    ],
  })
})

describe('finish a tool run', () => {
  it('refreshes the stack and selects the new version without changing the cover', async () => {
    const refreshStack = vi.fn().mockResolvedValue(null)

    useHistoryViewerStore.setState({ selectedId: 'output-one' })

    const outcome = await finishToolRun({ records: [completedRecord()], refreshStack })

    expect(refreshStack).toHaveBeenCalledWith('record-one')
    expect(outcome).toEqual({ versionId: 'version-new', isSelected: true })

    expect(useHistoryVersionStore.getState().viewed).toEqual({
      recordId: 'record-one',
      versionId: 'version-new',
    })

    expect((await getEditStack('record-one')).coverId).toBe('cover-before')
  })

  it('keeps the cover and the selection when the preview is closed', async () => {
    const refreshStack = vi.fn().mockResolvedValue(null)

    const outcome = await finishToolRun({ records: [completedRecord()], refreshStack })

    expect(refreshStack).toHaveBeenCalledWith('record-one')
    expect(outcome).toEqual({ versionId: 'version-new', isSelected: false })
    expect(useHistoryVersionStore.getState().viewed).toBeNull()
    expect((await getEditStack('record-one')).coverId).toBe('cover-before')
  })

  it('keeps a newer run selected after a late completion', async () => {
    const refreshStack = vi.fn().mockResolvedValue(null)

    useHistoryViewerStore.setState({ selectedId: 'output-one' })

    useHistoryVersionStore.setState({
      viewed: { recordId: 'record-one', versionId: 'run-two' },
    })

    runMeta.set('run-two', {
      recordId: 'record-one',
      itemId: 'output-one',
      kind: 'upscale',
      label: 'Upscale',
      body: {
        role: 'upscale',
        engine: 'builtin',
        source: { recordKind: 'image', recordId: 'record-one', outputId: 'output-one' },
        fromVersionId: null,
        inputs: { scale: 2 },
      },
    })

    runEntries.set('run-two', { record: runningRecord(), error: null, isDone: false })

    const outcome = await finishToolRun({ records: [completedRecord()], refreshStack })

    expect(outcome).toEqual({ versionId: 'version-new', isSelected: false })

    expect(useHistoryVersionStore.getState().viewed).toEqual({
      recordId: 'record-one',
      versionId: 'run-two',
    })
  })
})
