// @vitest-environment jsdom
import { renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { ToolCreateBody } from '@/core/api/tools'
import type { ToolRecord } from '@/core/schemas/tool-record'
import {
  TOOL_APP_CLOSED_REASON,
  TOOL_CANCEL_UNCONFIRMED_MESSAGE,
  TOOL_STOPPED_MESSAGE,
} from '@/core/tools/tool-types'
import { setToolActivity, useToolActivityStore } from '@/features/tools/tool-activity-store'
import { retryConfirmDescription } from '@/features/tools/tool-retry'
import { runEntries, runMeta } from '@/features/tools/tool-run'
import {
  activeToolRunsFor,
  cancelToolRun,
  dismissToolRun,
  latestToolRunFor,
  selectedToolRunFor,
  toolRunViewsFor,
  useToolRunKindState,
} from '@/features/tools/tool-run-status'
import { adoptStoppedToolRun } from '@/features/tools/tool-run-stopped'
import { useStoppedToolRuns } from '@/features/tools/use-stopped-tool-runs'
import { cancelTool, listTools, removeTool } from '@/lib/api/tools'
import { toast } from 'sonner'

vi.mock('sonner', () => {
  return { toast: { error: vi.fn(), info: vi.fn(), success: vi.fn() } }
})

vi.mock('@/lib/api/tools', () => {
  return {
    cancelTool: vi.fn(),
    createTool: vi.fn(),
    getTool: vi.fn(),
    listTools: vi.fn(),
    removeTool: vi.fn(),
  }
})

vi.mock('@/lib/history-feed-refresh', () => {
  return { refreshHistoryFeeds: vi.fn(async () => {}) }
})

vi.mock('@/lib/image-feed-refresh', () => {
  return { refreshImages: vi.fn(async () => {}) }
})

vi.mock('swr', () => {
  return { mutate: vi.fn(async () => {}) }
})

vi.mock('@/lib/api/edits', () => {
  return { getEditStack: vi.fn() }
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

function seedRun(entry: { record: ToolRecord | null; error: Error | null; isDone: boolean }): void {
  runMeta.set('run-one', {
    recordId: 'record-one',
    itemId: 'output-one',
    kind: 'upscale',
    label: 'Upscale',
    body: body(),
  })

  runEntries.set('run-one', entry)
}

describe('tool run views', () => {
  beforeEach(() => {
    runEntries.clear()
    runMeta.clear()
    vi.mocked(cancelTool).mockReset()
    vi.mocked(removeTool).mockReset()
    vi.mocked(removeTool).mockResolvedValue()
    vi.mocked(toast.error).mockReset()
  })

  it('reports an active run with no percent as indeterminate', () => {
    seedRun({ record: toolRecord('running'), error: null, isDone: false })

    const [view] = toolRunViewsFor('record-one')

    expect(view?.label).toBe('Upscale')
    expect(view?.progress).toBeNull()
    expect(view?.isWaiting).toBe(false)
    expect(view?.isDone).toBe(false)
  })

  it('reports a waiting run with its running tool label and keeps it cancellable', () => {
    seedRun({
      record: { ...toolRecord('waiting'), waitingFor: 'Restore' },
      error: null,
      isDone: false,
    })

    const view = latestToolRunFor('record-one', 'output-one')

    expect(view?.isWaiting).toBe(true)
    expect(view?.waitingFor).toBe('Restore')
    expect(view?.canCancel).toBe(true)
    expect(activeToolRunsFor('record-one')).toHaveLength(1)
  })

  it('keeps an app-closed run in the strip until dismissed', () => {
    const record = { ...toolRecord('cancelled'), reason: TOOL_APP_CLOSED_REASON }

    adoptStoppedToolRun(record)

    const view = latestToolRunFor('record-one', 'output-one')

    expect(view?.isInterrupted).toBe(true)
    expect(view?.error?.message).toBe(TOOL_STOPPED_MESSAGE)
    expect(activeToolRunsFor('record-one')).toHaveLength(1)

    dismissToolRun('run-one')

    expect(activeToolRunsFor('record-one')).toHaveLength(0)
  })

  it('keeps a failed run in the strip with its reason until dismissed', () => {
    seedRun({ record: null, error: new Error('Upscale failed'), isDone: true })

    const view = latestToolRunFor('record-one', 'output-one')

    expect(view?.isFailed).toBe(true)
    expect(view?.error?.message).toBe('Upscale failed')
    expect(activeToolRunsFor('record-one')).toHaveLength(1)

    dismissToolRun('run-one')

    expect(activeToolRunsFor('record-one')).toHaveLength(0)
  })

  it('keeps a no-faces run in the strip until dismissed', () => {
    seedRun({
      record: { ...toolRecord('completed'), outcome: 'no-faces' },
      error: null,
      isDone: true,
    })

    const view = latestToolRunFor('record-one', 'output-one')

    expect(view?.outcome).toBe('no-faces')
    expect(activeToolRunsFor('record-one')).toHaveLength(1)

    dismissToolRun('run-one')

    expect(activeToolRunsFor('record-one')).toHaveLength(0)
  })

  it('drops a cancelled waiting run and its activity after the outcome', async () => {
    seedRun({
      record: { ...toolRecord('waiting'), waitingFor: 'Upscale' },
      error: null,
      isDone: false,
    })

    setToolActivity({
      toolKind: 'upscale',
      recordId: 'record-one',
      activity: { phase: 'waiting', position: 1, updatedAt: Date.now() },
    })

    vi.mocked(cancelTool).mockResolvedValue('cancelled')

    await cancelToolRun('run-one')

    expect(toolRunViewsFor('record-one')).toHaveLength(0)
    expect(useToolActivityStore.getState().byKey).toEqual({})
  })

  it('keeps an unconfirmed run visible with its cancel_unconfirmed state', async () => {
    seedRun({ record: toolRecord('running'), error: null, isDone: false })

    vi.mocked(cancelTool).mockResolvedValue('unconfirmed')

    await cancelToolRun('run-one')

    const [view] = toolRunViewsFor('record-one')

    expect(view?.status).toBe('cancel_unconfirmed')
    expect(view?.error?.message).toBe(TOOL_CANCEL_UNCONFIRMED_MESSAGE)
    expect(view?.isFailed).toBe(true)
    expect(view?.canCancel).toBe(false)
    expect(activeToolRunsFor('record-one')).toHaveLength(1)
    expect(runMeta.has('run-one')).toBe(true)
  })

  it('keeps a run when the cancel request fails and reports the error', async () => {
    seedRun({ record: toolRecord('running'), error: null, isDone: false })

    vi.mocked(cancelTool).mockRejectedValue(new Error('Network down'))

    await expect(cancelToolRun('run-one')).resolves.toBeUndefined()

    expect(toolRunViewsFor('record-one')).toHaveLength(1)
    expect(runMeta.has('run-one')).toBe(true)
    expect(toast.error).toHaveBeenCalledWith('Network down')
  })

  it('catches a remove failure when dismissing a done run', async () => {
    seedRun({
      record: toolRecord('failed'),
      error: new Error('The tool run failed'),
      isDone: true,
    })

    vi.mocked(removeTool).mockRejectedValue(new Error('Cancel not confirmed'))

    dismissToolRun('run-one')

    await Promise.resolve()

    expect(toolRunViewsFor('record-one')).toHaveLength(0)
    expect(toast.error).toHaveBeenCalled()
  })

  it('removes a dismissed run from every read', () => {
    seedRun({ record: toolRecord('running'), error: null, isDone: false })

    dismissToolRun('run-one')

    expect(toolRunViewsFor('record-one')).toHaveLength(0)
    expect(latestToolRunFor('record-one', 'output-one')).toBeNull()
  })
})

describe('dismissed completed run cleanup', () => {
  beforeEach(() => {
    runEntries.clear()
    runMeta.clear()
    vi.mocked(listTools).mockResolvedValue([])
    vi.mocked(removeTool).mockResolvedValue()
  })

  it('deletes a dismissed completed no-faces run so boot adoption skips it', async () => {
    seedRun({
      record: { ...toolRecord('completed'), outcome: 'no-faces' },
      error: null,
      isDone: true,
    })

    dismissToolRun('run-one')

    expect(removeTool).toHaveBeenCalledWith('run-one')

    renderHook(() => {
      useStoppedToolRuns()
    })

    await waitFor(() => {
      expect(listTools).toHaveBeenCalled()
    })

    expect(runMeta.has('run-one')).toBe(false)
    expect(activeToolRunsFor('record-one')).toHaveLength(0)
  })
})

describe('selected tool run', () => {
  beforeEach(() => {
    runEntries.clear()
    runMeta.clear()
  })

  it('returns the run only while its own row is selected', () => {
    seedRun({ record: toolRecord('running'), error: null, isDone: false })

    const selected = selectedToolRunFor('record-one', {
      recordId: 'record-one',
      versionId: 'run-one',
    })

    expect(selected?.id).toBe('run-one')

    const otherVersion = selectedToolRunFor('record-one', {
      recordId: 'record-one',
      versionId: 'version-two',
    })

    expect(otherVersion).toBeUndefined()

    const otherRecord = selectedToolRunFor('record-one', {
      recordId: 'record-two',
      versionId: 'run-one',
    })

    expect(otherRecord).toBeUndefined()
  })

  it('keeps a failed run in the strip but never selects it as active', () => {
    seedRun({ record: null, error: new Error('Upscale failed'), isDone: true })

    expect(
      selectedToolRunFor('record-one', { recordId: 'record-one', versionId: 'run-one' }),
    ).toBeUndefined()

    expect(activeToolRunsFor('record-one')).toHaveLength(1)
  })

  it('keeps a no-faces run in the strip but never selects it as active', () => {
    seedRun({
      record: { ...toolRecord('completed'), outcome: 'no-faces' },
      error: null,
      isDone: true,
    })

    expect(
      selectedToolRunFor('record-one', { recordId: 'record-one', versionId: 'run-one' }),
    ).toBeUndefined()

    expect(activeToolRunsFor('record-one')).toHaveLength(1)
  })
})

describe('tool run kind state', () => {
  beforeEach(() => {
    runEntries.clear()
    runMeta.clear()
  })

  it('stays idle for a completed record until its selection finishes', () => {
    seedRun({ record: toolRecord('completed'), error: null, isDone: false })

    const { result } = renderHook(() => {
      return useToolRunKindState('upscale')
    })

    expect(result.current.isRunning).toBe(false)
    expect(result.current.activeIds).toEqual([])
  })

  it('reports an active record as running', () => {
    seedRun({ record: toolRecord('running'), error: null, isDone: false })

    const { result } = renderHook(() => {
      return useToolRunKindState('upscale')
    })

    expect(result.current.isRunning).toBe(true)
    expect(result.current.activeIds).toEqual(['run-one'])
  })
})

describe('retryConfirmDescription', () => {
  it('confirms a paid custom retry and skips a free builtin one', () => {
    const custom = retryConfirmDescription({ engine: 'custom', label: 'X', estimatedUsd: 0.05 })

    expect(custom).toBe('Retry X for ~$0.05?')
    expect(retryConfirmDescription({ engine: 'builtin', label: 'X', estimatedUsd: 0 })).toBeNull()
  })
})
