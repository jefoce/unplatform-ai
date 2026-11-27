// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { ToolCreateBody } from '@/core/api/tools'
import type { ToolRecord } from '@/core/schemas/tool-record'
import { ToolRunButton } from '@/features/generator/generate/ToolRunButton'
import { setToolActivity, useToolActivityStore } from '@/features/tools/tool-activity-store'
import { runEntries, runMeta } from '@/features/tools/tool-run'

const { cancelTool } = vi.hoisted(() => {
  return { cancelTool: vi.fn() }
})

vi.mock('@/lib/api/tools', () => {
  return { cancelTool, createTool: vi.fn(), getTool: vi.fn() }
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

beforeEach(() => {
  runEntries.clear()
  runMeta.clear()
  cancelTool.mockClear()
  useToolActivityStore.setState({ byKey: {} })
})

afterEach(cleanup)

describe('tool mode primary action', () => {
  it('shows the run status and a Cancel action', () => {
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

    render(
      <ToolRunButton
        toolKind="upscale"
        recordId="record-one"
        label="Upscale"
        progressLabel="Upscaling"
        isDisabled={false}
        onRun={vi.fn()}
      />,
    )

    expect(screen.getByText('Upscaling 40%')).toBeDefined()

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(cancelTool).toHaveBeenCalledWith('run-one')
  })
})
