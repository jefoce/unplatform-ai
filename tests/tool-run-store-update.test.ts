import { beforeEach, describe, expect, it } from 'vitest'

import type { ToolRecord } from '@/core/schemas/tool-record'
import { runEntries, runMeta, useToolRunStore } from '@/features/tools/tool-run'

function toolRecord(progress: number): ToolRecord {
  const now = '2026-01-01T00:00:00.000Z'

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
    status: 'running',
    progress,
    cost: { currency: 'USD', estimatedUsd: 0, actualUsd: null, priceSource: 'mock' },
  }
}

beforeEach(() => {
  runEntries.clear()
  runMeta.clear()
  useToolRunStore.setState({ version: 0 })
})

describe('tool run store update', () => {
  it('skips the version bump when the polled record did not change', () => {
    const record = toolRecord(10)
    const entry = { record, error: null, isDone: false }

    useToolRunStore.getState().update('run-one', entry)
    const version = useToolRunStore.getState().version

    useToolRunStore.getState().update('run-one', { ...entry, record: toolRecord(10) })

    expect(useToolRunStore.getState().version).toBe(version)
  })

  it('bumps the version when progress changes', () => {
    const entry = { record: toolRecord(10), error: null, isDone: false }

    useToolRunStore.getState().update('run-one', entry)

    const version = useToolRunStore.getState().version

    useToolRunStore.getState().update('run-one', { ...entry, record: toolRecord(20) })

    expect(useToolRunStore.getState().version).toBe(version + 1)
  })
})
