// @vitest-environment jsdom
import { renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { ToolRecord } from '@/core/schemas/tool-record'
import {
  TOOL_APP_CLOSED_REASON,
  TOOL_CANCEL_UNCONFIRMED_MESSAGE,
  TOOL_STOPPED_MESSAGE,
} from '@/core/tools/tool-types'
import { runEntries, runMeta } from '@/features/tools/tool-run'
import { toolRunById } from '@/features/tools/tool-run-status'
import { useStoppedToolRuns } from '@/features/tools/use-stopped-tool-runs'
import { listTools } from '@/lib/api/tools'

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

function stoppedRecord(overrides: Partial<ToolRecord>): ToolRecord {
  const now = new Date().toISOString()

  return {
    id: 'tool-one',
    createdAt: now,
    updatedAt: now,
    role: 'upscale',
    engine: 'builtin',
    source: { recordKind: 'image', recordId: 'record-one', outputId: 'output-one' },
    fromVersionId: null,
    inputs: { scale: 2, modelId: 'realesrgan' },
    outputs: [],
    status: 'cancelled',
    cost: { currency: 'USD', estimatedUsd: 0, actualUsd: null, priceSource: 'mock' },
    ...overrides,
  }
}

describe('useStoppedToolRuns', () => {
  beforeEach(() => {
    runEntries.clear()
    runMeta.clear()
    vi.mocked(listTools).mockReset()
  })

  it('adopts cancel_unconfirmed runs and app-closed cancelled runs', async () => {
    const unconfirmed = stoppedRecord({ id: 'tool-unconfirmed', status: 'cancel_unconfirmed' })

    const appClosed = stoppedRecord({
      id: 'tool-closed',
      status: 'cancelled',
      reason: TOOL_APP_CLOSED_REASON,
    })

    vi.mocked(listTools).mockResolvedValue([unconfirmed, appClosed])

    renderHook(() => {
      useStoppedToolRuns()
    })

    await waitFor(() => {
      expect(runMeta.has('tool-unconfirmed')).toBe(true)
    })

    expect(runMeta.has('tool-closed')).toBe(true)

    const unconfirmedView = toolRunById('tool-unconfirmed')

    expect(unconfirmedView?.status).toBe('cancel_unconfirmed')
    expect(unconfirmedView?.error?.message).toBe(TOOL_CANCEL_UNCONFIRMED_MESSAGE)
    expect(unconfirmedView?.isDone).toBe(true)

    const closedView = toolRunById('tool-closed')

    expect(closedView?.isInterrupted).toBe(true)
    expect(closedView?.error?.message).toBe(TOOL_STOPPED_MESSAGE)
  })
})
