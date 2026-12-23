import { describe, expect, it } from 'vitest'

import { isOneOf } from '@/core/guards'
import type { ModelInstallView } from '@/core/models/model-types'
import type { GenerationRecord } from '@/core/schemas/generation-record'
import type { ImageRecord } from '@/core/schemas/image-record'
import { TOOL_ACTIVE_STATUSES, TOOL_STATUSES, TOOL_STOPPED_MESSAGE } from '@/core/tools/tool-types'
import type { ToolRunView } from '@/features/tools/tool-run-types'

import type { JobEntry, JobSources, ToolJobSource } from '../src/features/history/list/job-types'
import { buildJobEntries } from '../src/features/history/list/jobs-model'
import { record } from './helpers/history'
import { toolRunView } from './helpers/tool-run-view'

function video(id: string, overrides: Partial<GenerationRecord> = {}): GenerationRecord {
  return { ...record(id), ...overrides }
}

function image(id: string, overrides: Partial<ImageRecord> = {}): ImageRecord {
  return {
    id,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    status: 'submitting',
    provider: 'openrouter',
    preset: { id: 'gpt-image-2.5-sunburst', title: 'Sunburst', slug: 'sunburst' },
    input: {
      presetId: 'gpt-image-2.5-sunburst',
      prompt: 'a cat',
      count: 1,
      aspectRatio: '1:1',
      resolution: null,
      quality: 'high',
      background: 'auto',
      references: [],
      seed: null,
    },
    outputs: [],
    seedUsed: null,
    cost: {
      pricingVersion: 0,
      currency: 'USD',
      unit: 'token',
      estimatedUsd: 0,
      actualUsd: null,
      priceSource: 'mock',
      billed: null,
    },
    ...overrides,
  }
}

function toolSource(overrides: Partial<ToolRunView> = {}): ToolJobSource {
  return {
    view: toolRunView({ status: 'queued', overrides }),
    recordKind: 'video',
    versionId: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: null,
    hasRecord: true,
  }
}

const DOWNLOAD: ModelInstallView = {
  id: 'realesr-x4v3',
  toolRole: 'upscale',
  title: 'RealESR',
  tier: 'fast',
  floor: 0,
  license: { id: 'mit', url: 'https://example.com' },
  licenseNotice: null,
  state: 'downloading',
  bytesOnDisk: 50,
  totalBytes: 100,
  error: null,
  errorKind: null,
}

function build(sources: Partial<JobSources>): JobEntry[] {
  return buildJobEntries({
    sources: {
      videoRecords: [],
      imageRecords: [],
      toolRuns: [],
      downloads: [],
      ...sources,
    },
  })
}

describe('buildJobEntries with a queued run', () => {
  it('keeps three rows when a queued run joins two waiting runs', () => {
    const entries = build({
      toolRuns: [
        toolSource({
          id: 'run-a',
          recordId: 'record-a',
          itemId: 'item-a',
          status: 'waiting',
          isWaiting: true,
        }),
        toolSource({
          id: 'run-b',
          recordId: 'record-b',
          itemId: 'item-b',
          status: 'waiting',
          isWaiting: true,
        }),
        toolSource({ id: 'run-c', recordId: 'record-c', itemId: 'item-c', status: 'queued' }),
      ],
    })

    expect(
      entries.map((entry) => {
        return entry.id
      }),
    ).toEqual(['tool:run-a', 'tool:run-b', 'tool:run-c'])

    expect(
      entries.every((entry) => {
        return entry.group === 'waiting'
      }),
    ).toBe(true)
  })
})

describe('buildJobEntries with a running run', () => {
  it('shows the frame ETA next to the running status', () => {
    const entries = build({
      toolRuns: [toolSource({ id: 'run-e', status: 'running', progress: 40, etaSeconds: 45 })],
    })

    expect(entries[0]?.statusText).toBe('Running · ~45s')
  })
})

describe('buildJobEntries', () => {
  it('counts video, image, tool and download jobs', () => {
    const entries = build({
      videoRecords: [video('v1', { status: 'in_progress' })],
      imageRecords: [image('3f2504e0-4f89-41d3-9a0c-0305e82c3301')],
      toolRuns: [toolSource()],
      downloads: [DOWNLOAD],
    })

    expect(entries).toHaveLength(4)

    expect(
      entries.map((entry) => {
        return entry.category
      }),
    ).toEqual(['video', 'image', 'tools', 'downloads'])
  })

  it('numbers waiting jobs by creation order', () => {
    const entries = build({
      videoRecords: [
        video('v1', { status: 'pending', createdAt: '2026-01-01T00:00:00.000Z' }),
        video('v2', { status: 'pending', createdAt: '2026-01-01T00:01:00.000Z' }),
      ],
    })

    expect(
      entries.map((entry) => {
        return entry.queuePosition
      }),
    ).toEqual([1, 2])
  })

  it('moves the second job to first when the first one ends', () => {
    const first = video('v1', { status: 'pending', createdAt: '2026-01-01T00:00:00.000Z' })
    const second = video('v2', { status: 'pending', createdAt: '2026-01-01T00:01:00.000Z' })
    const before = build({ videoRecords: [first, second] })

    const after = build({
      videoRecords: [video('v1', { status: 'in_progress', createdAt: first.createdAt }), second],
    })

    const beforeWaiting = before.filter((entry) => {
      return entry.group === 'waiting'
    })

    const afterWaiting = after.filter((entry) => {
      return entry.group === 'waiting'
    })

    expect(
      beforeWaiting.map((entry) => {
        return entry.queuePosition
      }),
    ).toEqual([1, 2])

    expect(afterWaiting).toHaveLength(1)
    expect(afterWaiting[0]?.queuePosition).toBe(1)
  })
})

describe('buildJobEntries actions', () => {
  it('drops every finished, failed or cancelled job', () => {
    const entries = build({
      videoRecords: [
        video('done', { status: 'completed' }),
        video('cancelled', { status: 'cancelled' }),
      ],
      imageRecords: [image('3f2504e0-4f89-41d3-9a0c-0305e82c3301', { status: 'completed' })],
      toolRuns: [toolSource({ status: 'completed', isDone: true })],
    })

    expect(entries).toHaveLength(0)
  })

  it('keeps the cancel action of a waiting tool and a downloading model', () => {
    const entries = build({ toolRuns: [toolSource()], downloads: [DOWNLOAD] })

    const tool = entries.find((entry) => {
      return entry.category === 'tools'
    })

    const download = entries.find((entry) => {
      return entry.category === 'downloads'
    })

    expect(tool?.cancel).toEqual({ kind: 'tool', runId: 'run-one' })
    expect(download?.cancel).toEqual({ kind: 'download', modelId: 'realesr-x4v3' })
  })

  it('lists an upload tool run without a target', () => {
    const entries = build({
      toolRuns: [
        {
          ...toolSource({ recordId: '', itemId: '' }),
          hasRecord: false,
        },
      ],
    })

    expect(entries).toHaveLength(1)
    expect(entries[0]?.target).toBeNull()
  })
})

describe('buildJobEntries app closed', () => {
  it('keeps an app-closed tool run with its stopped text and a retry', () => {
    const entries = build({
      toolRuns: [
        toolSource({
          status: 'cancelled',
          isCancelled: true,
          isInterrupted: true,
          isFailed: true,
        }),
      ],
    })

    expect(entries).toHaveLength(1)

    const [entry] = entries

    expect(entry?.group).toBe('waiting')
    expect(entry?.statusText).toBe(TOOL_STOPPED_MESSAGE)
    expect(entry?.queuePosition).toBeNull()
    expect(entry?.isActive).toBe(false)
    expect(entry?.retry).toEqual({ kind: 'tool', runId: 'run-one' })
    expect(entry?.cancel).toEqual({ kind: 'tool-dismiss', runId: 'run-one' })
  })
})

describe('buildJobEntries tool status coverage', () => {
  it('lists every active tool status and drops every terminal one', () => {
    for (const status of TOOL_STATUSES) {
      const isActive = isOneOf(TOOL_ACTIVE_STATUSES, status)
      const entries = build({ toolRuns: [toolSource({ status, isDone: !isActive })] })

      if (isActive) {
        expect(entries, `active ${status}`).toHaveLength(1)
        expect(entries[0]?.category).toBe('tools')
        expect(entries[0]?.isActive).toBe(true)
      } else {
        expect(entries, `terminal ${status}`).toHaveLength(0)
      }
    }
  })
})
