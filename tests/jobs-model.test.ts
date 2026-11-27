import { describe, expect, it } from 'vitest'

import type { ModelInstallView } from '@/core/models/model-types'
import type { GenerationRecord } from '@/core/schemas/generation-record'
import type { ImageRecord } from '@/core/schemas/image-record'
import type { ToolRunView } from '@/features/tools/tool-run-status'

import type { JobEntry, JobSources, ToolJobSource } from '../src/features/history/list/job-types'
import { buildJobEntries } from '../src/features/history/list/jobs-model'
import { record } from './helpers/history'

const NOW = Date.parse('2026-01-01T00:10:00.000Z')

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
    view: {
      id: 'run-one',
      recordId: 'record-one',
      itemId: 'item-one',
      kind: 'upscale',
      label: 'Upscale',
      status: 'queued',
      progress: null,
      waitingFor: null,
      error: null,
      isDone: false,
      isFailed: false,
      isCancelled: false,
      isWaiting: false,
      canCancel: true,
      ...overrides,
    },
    recordKind: 'video',
    versionId: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: null,
  }
}

const DOWNLOAD: ModelInstallView = {
  id: 'realesr-x4v3',
  toolRole: 'upscale',
  title: 'RealESR',
  tier: 'fast',
  floor: 0,
  license: { id: 'mit', url: 'https://example.com' },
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
    now: NOW,
  })
}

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

  it('drops finished jobs older than ten minutes', () => {
    const entries = build({
      videoRecords: [
        video('old', { status: 'completed', updatedAt: '2025-12-31T23:50:00.000Z' }),
        video('recent', { status: 'completed', updatedAt: '2026-01-01T00:06:00.000Z' }),
      ],
    })

    expect(
      entries.map((entry) => {
        return entry.id
      }),
    ).toEqual(['video:recent'])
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
})
