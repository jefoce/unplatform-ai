// @vitest-environment jsdom
import { toast } from 'sonner'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { ToolCreateBody } from '@/core/api/tools'
import type { ToolRecord } from '@/core/schemas/tool-record'
import { TOOL_CANCEL_UNCONFIRMED_MESSAGE } from '@/core/tools/tool-types'
import { setToolActivity, useToolActivityStore } from '@/features/tools/tool-activity-store'
import { runEntries, runMeta } from '@/features/tools/tool-run'
import {
  activeToolRunsFor,
  cancelToolRun,
  dismissToolRun,
  toolRunViewsFor,
} from '@/features/tools/tool-run-status'
import { cancelTool, removeTool } from '@/lib/api/tools'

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

beforeEach(() => {
  runEntries.clear()
  runMeta.clear()
  vi.mocked(cancelTool).mockReset()
  vi.mocked(removeTool).mockReset()
  vi.mocked(removeTool).mockResolvedValue(undefined)
  vi.mocked(toast.error).mockReset()
  useToolActivityStore.setState({ byKey: {} })
})

describe('tool run cancel outcomes', () => {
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
})
