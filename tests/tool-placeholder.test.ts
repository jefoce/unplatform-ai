// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { ToolCreateBody } from '@/core/api/tools'
import { DEFAULT_FILTERS } from '@/core/feed/history-filters'
import type { ToolRecord } from '@/core/schemas/tool-record'
import type { HistoryFilters } from '@/core/types'
import { toolPlaceholderItems } from '@/features/tools/tool-placeholder'
import { runEntries, runMeta, useToolRunStore } from '@/features/tools/tool-run'
import { useToolPlaceholderItems } from '@/features/tools/use-tool-placeholder-items'
import { isVideoItem } from '@/lib/feed/output-items'

const RUN = 'run-one'

interface VideoPlaceholderParams {
  body?: Partial<ToolCreateBody>
  record?: ToolRecord['status'] | null
  loaded?: string[]
  filters?: HistoryFilters
}

function body(overrides: Partial<ToolCreateBody> = {}): ToolCreateBody {
  return {
    role: 'upscale_video',
    engine: 'builtin',
    source: { uploadId: 'upload-one' },
    fromVersionId: null,
    inputs: { scale: 2 },
    origin: { kind: 'tool', tool: 'upscale', options: {} },
    destination: 'new-item',
    ...overrides,
  }
}

function toolRecord(status: ToolRecord['status']): ToolRecord {
  const now = new Date().toISOString()

  return {
    id: RUN,
    createdAt: now,
    updatedAt: now,
    role: 'upscale_video',
    engine: 'builtin',
    source: { uploadId: 'upload-one' },
    fromVersionId: null,
    inputs: { scale: 2 },
    outputs: [],
    status,
    cost: { currency: 'USD', estimatedUsd: 0, actualUsd: null, priceSource: 'mock' },
  }
}

function videoPlaceholder(params: VideoPlaceholderParams = {}) {
  runMeta.set(RUN, {
    recordId: '',
    itemId: '',
    kind: 'upscale',
    label: 'Upscale 2x',
    body: body(params.body),
  })

  if (params.record !== null) {
    runEntries.set(RUN, {
      record: toolRecord(params.record ?? 'queued'),
      error: null,
      isDone: false,
    })
  }

  return toolPlaceholderItems({
    recordKind: 'video',
    loadedRecordIds: new Set(params.loaded ?? []),
    filters: params.filters,
  })
}

beforeEach(() => {
  runEntries.clear()
  runMeta.clear()
})

afterEach(() => {
  runEntries.clear()
  runMeta.clear()
})

describe('video tool placeholder', () => {
  it('keeps the card in the tab the run started from', () => {
    const [placeholder] = videoPlaceholder({
      body: { origin: { kind: 'tool', tool: 'upscale', options: { tab: 'references' } } },
    })

    if (placeholder === undefined || !isVideoItem(placeholder)) {
      throw new Error('missing video placeholder')
    }

    expect(placeholder.source.input.tab).toBe('references')
  })

  it('keeps the card under the default filters', () => {
    const placeholders = videoPlaceholder({ filters: { ...DEFAULT_FILTERS } })

    expect(placeholders).toHaveLength(1)
  })

  it('uses the video tab when the run did not carry one', () => {
    const [placeholder] = videoPlaceholder()

    if (placeholder === undefined || !isVideoItem(placeholder)) {
      throw new Error('missing video placeholder')
    }

    expect(placeholder.source.input.tab).toBe('frames')
  })

  it('makes no card for a run that only adds a version', () => {
    const placeholders = videoPlaceholder({
      body: {
        source: { recordKind: 'video', recordId: 'record-one', outputId: 'output-one' },
        destination: 'version',
      },
    })

    expect(placeholders).toEqual([])
  })

  it('drops the card once the loaded record replaces it', () => {
    const placeholders = videoPlaceholder({ loaded: [RUN] })

    expect(placeholders).toEqual([])
  })

  it('keeps a references-origin placeholder in references mode', () => {
    const placeholders = videoPlaceholder({
      filters: { mode: 'references' },
      body: { origin: { kind: 'tool', tool: 'upscale', options: { tab: 'references' } } },
    })

    expect(placeholders).toHaveLength(1)
  })

  it('hides a references-origin placeholder in frames mode', () => {
    const placeholders = videoPlaceholder({
      filters: { mode: 'frames' },
      body: { origin: { kind: 'tool', tool: 'upscale', options: { tab: 'references' } } },
    })

    expect(placeholders).toEqual([])
  })

  it('leaves no placeholder for a completed run the filters exclude', () => {
    const placeholders = videoPlaceholder({
      record: 'completed',
      filters: { mode: 'frames' },
      body: { origin: { kind: 'tool', tool: 'upscale', options: { tab: 'references' } } },
    })

    expect(placeholders).toEqual([])
  })

  it('does not bring a done placeholder back after its record was seen and removed', () => {
    videoPlaceholder({ record: 'completed', loaded: [RUN] })

    const placeholders = toolPlaceholderItems({
      recordKind: 'video',
      loadedRecordIds: new Set(),
    })

    expect(placeholders).toEqual([])
  })

  it('shows the Quality model from the run inputs', () => {
    const [placeholder] = videoPlaceholder({
      body: { inputs: { scale: 2, modelId: 'upscale-quality' } },
    })

    expect(placeholder?.tool?.engineLine).toBe('Local · Quality')
    expect(placeholder?.tool?.settings[0]?.label).toBe('Quality')
  })
})

describe('record-source new-item placeholders', () => {
  it('shows a placeholder card for a new-item run on a history item', () => {
    runMeta.set(RUN, {
      recordId: 'record-one',
      itemId: 'output-one',
      kind: 'upscale',
      label: 'Upscale 2x',
      body: body({
        role: 'upscale',
        source: { recordKind: 'image', recordId: 'record-one', outputId: 'output-one' },
        fromVersionId: 'version-one',
        inputs: { scale: 2 },
      }),
    })

    runEntries.set(RUN, {
      record: {
        ...toolRecord('running'),
        role: 'upscale',
        source: { recordKind: 'image', recordId: 'record-one' },
      },
      error: null,
      isDone: false,
    })

    const placeholders = toolPlaceholderItems({
      recordKind: 'image',
      loadedRecordIds: new Set(),
    })

    expect(placeholders).toHaveLength(1)
    expect(placeholders[0]?.toolRunId).toBe(RUN)
    expect(placeholders[0]?.thumbSrc).toContain('/api/thumbs/edits/record-one/version-one')
    expect(placeholders[0]?.tool?.sourceLabel).toBe('from history')
  })
})

describe('useToolPlaceholderItems subscriptions', () => {
  const params = { recordKind: 'video' as const, loadedRecordIds: new Set<string>() }

  it('skips renders when an edit run changes progress', () => {
    runMeta.set(RUN, {
      recordId: 'record-one',
      itemId: 'output-one',
      kind: 'upscale',
      label: 'Upscale 2x',
      body: body({
        destination: 'version',
        source: { recordKind: 'video', recordId: 'record-one', outputId: 'output-one' },
      }),
    })

    runEntries.set(RUN, {
      record: { ...toolRecord('running'), progress: 10 },
      error: null,
      isDone: false,
    })

    let renders = 0

    const { result } = renderHook(() => {
      renders += 1

      return useToolPlaceholderItems(params)
    })

    expect(result.current).toEqual([])

    act(() => {
      useToolRunStore.getState().update(RUN, {
        record: { ...toolRecord('running'), progress: 40 },
        error: null,
        isDone: false,
      })
    })

    expect(renders).toBe(1)
  })

  it('skips progress renders but drops a cancelled placeholder', () => {
    runMeta.set(RUN, {
      recordId: '',
      itemId: '',
      kind: 'upscale',
      label: 'Upscale 2x',
      body: body(),
    })

    runEntries.set(RUN, {
      record: { ...toolRecord('running'), progress: 10 },
      error: null,
      isDone: false,
    })

    let renders = 0

    const { result } = renderHook(() => {
      renders += 1

      return useToolPlaceholderItems(params)
    })

    expect(result.current).toHaveLength(1)

    act(() => {
      useToolRunStore.getState().update(RUN, {
        record: { ...toolRecord('running'), progress: 40 },
        error: null,
        isDone: false,
      })
    })

    expect(renders).toBe(1)

    act(() => {
      useToolRunStore.getState().update(RUN, {
        record: toolRecord('cancelled'),
        error: null,
        isDone: false,
      })
    })

    expect(renders).toBe(2)
    expect(result.current).toEqual([])
  })
})
