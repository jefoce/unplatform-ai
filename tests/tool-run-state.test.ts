// @vitest-environment jsdom
import { renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { ToolCreateBody } from '@/core/api/tools'
import type { ToolRecord } from '@/core/schemas/tool-record'
import { useToolRunState } from '@/features/generator/generate/use-tool-run-state'
import { setToolActivity, useToolActivityStore } from '@/features/tools/tool-activity-store'
import { runEntries, runMeta } from '@/features/tools/tool-run'

const { cancelTool, removeTool } = vi.hoisted(() => {
  return { cancelTool: vi.fn(), removeTool: vi.fn() }
})

vi.mock('@/lib/api/tools', () => {
  return { cancelTool, createTool: vi.fn(), getTool: vi.fn(), removeTool }
})

function body(): ToolCreateBody {
  return {
    role: 'upscale',
    engine: 'builtin',
    source: { recordKind: 'image', recordId: 'record-one', outputId: 'output-one' },
    fromVersionId: null,
    inputs: { scale: 2, modelId: 'realesrgan' },
  }
}

function runningRecord(): ToolRecord {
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
    status: 'running',
    cost: { currency: 'USD', estimatedUsd: 0, actualUsd: null, priceSource: 'mock' },
  }
}

function renderRun() {
  return renderHook(() => {
    return useToolRunState({ toolKind: 'upscale', recordId: 'record-one', label: 'Upscale' })
  })
}

beforeEach(() => {
  runEntries.clear()
  runMeta.clear()
  cancelTool.mockClear()
  removeTool.mockClear()
  useToolActivityStore.setState({ byKey: {} })
})

describe('tool run state', () => {
  it('shows the run status and cancels the matching run', () => {
    runMeta.set('run-one', {
      recordId: 'record-one',
      itemId: 'output-one',
      kind: 'upscale',
      label: 'Upscale',
      body: body(),
    })

    runEntries.set('run-one', { record: runningRecord(), error: null, isDone: false })

    setToolActivity({
      toolKind: 'upscale',
      recordId: 'record-one',
      activity: { phase: 'running', percent: 40, updatedAt: 0 },
    })

    const { result } = renderRun()

    expect(result.current.text).toBe('Upscale 40%')
    expect(result.current.isRunning).toBe(true)
    expect(result.current.isFailed).toBe(false)

    result.current.cancel()

    expect(cancelTool).toHaveBeenCalledWith('run-one')
  })

  it('reports a failed run and dismisses it', () => {
    runMeta.set('run-one', {
      recordId: 'record-one',
      itemId: 'output-one',
      kind: 'upscale',
      label: 'Upscale',
      body: body(),
    })

    runEntries.set('run-one', {
      record: null,
      error: new Error('The tool run failed'),
      isDone: true,
    })

    setToolActivity({
      toolKind: 'upscale',
      recordId: 'record-one',
      activity: { phase: 'failed', message: 'The tool run failed', updatedAt: 0 },
    })

    const { result } = renderRun()

    expect(result.current.isFailed).toBe(true)
    expect(result.current.isRunning).toBe(false)
    expect(result.current.message).toBe('The tool run failed')
    expect(result.current.text).toBe('Upscale')

    result.current.dismiss()

    expect(runEntries.size).toBe(0)
    expect(removeTool).toHaveBeenCalledWith('run-one')
  })
})
