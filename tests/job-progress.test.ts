import { isNil } from 'lodash-es'
import { describe, expect, it } from 'vitest'

import type { ModelInstallView } from '@/core/models/model-types'
import { progressView } from '@/core/progress'
import type { GenerationRecord } from '@/core/schemas/generation-record'
import type { ImageRecord } from '@/core/schemas/image-record'
import type { ToolRunView } from '@/features/tools/tool-run-status'

import type { JobEntry, JobSources, ToolJobSource } from '../src/features/history/list/job-types'
import { buildJobEntries } from '../src/features/history/list/jobs-model'
import { record } from './helpers/history'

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
      status: 'running',
      progress: null,
      waitingFor: null,
      error: null,
      outcome: null,
      isDone: false,
      isFailed: false,
      isCancelled: false,
      isInterrupted: false,
      isWaiting: false,
      canCancel: true,
      ...overrides,
    },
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

function viewOf(sources: Partial<JobSources>) {
  const [entry] = build(sources)

  if (isNil(entry)) {
    throw new Error('expected one job entry')
  }

  return progressView(entry)
}

describe('progressView sources', () => {
  it('draws a ring for a running API video generation', () => {
    const view = viewOf({
      videoRecords: [video('v1', { status: 'in_progress', progress: progress(42) })],
    })

    expect(view).toEqual({ kind: 'ring', value: 42 })
  })

  it('draws a ring for a running API image generation', () => {
    const view = viewOf({
      imageRecords: [image('3f2504e0-4f89-41d3-9a0c-0305e82c3301', { submit: upload(80) })],
    })

    expect(view).toEqual({ kind: 'ring', value: 80 })
  })

  it('draws a ring for a local tool run', () => {
    const view = viewOf({ toolRuns: [toolSource({ kind: 'upscale', progress: 35 })] })

    expect(view).toEqual({ kind: 'ring', value: 35 })
  })

  it('draws a ring for a custom tool run', () => {
    const view = viewOf({
      toolRuns: [toolSource({ kind: 'remove_background', progress: 60 })],
    })

    expect(view).toEqual({ kind: 'ring', value: 60 })
  })

  it('draws a ring for a model download', () => {
    expect(viewOf({ downloads: [DOWNLOAD] })).toEqual({ kind: 'ring', value: 50 })
  })

  it('uses one spinner for a waiting generation', () => {
    const view = viewOf({
      videoRecords: [video('v1', { status: 'pending', progress: progress(0) })],
    })

    expect(view).toEqual({ kind: 'spinner' })
  })

  it('uses one spinner for a waiting tool run', () => {
    const view = viewOf({
      toolRuns: [toolSource({ status: 'waiting', isWaiting: true, progress: null })],
    })

    expect(view).toEqual({ kind: 'spinner' })
  })

  it('uses one spinner while a tool run is saving', () => {
    const view = viewOf({ toolRuns: [toolSource({ status: 'saving', progress: 100 })] })

    expect(view).toEqual({ kind: 'spinner' })
  })

  it('uses one spinner while an image is saving', () => {
    const view = viewOf({
      imageRecords: [image('3f2504e0-4f89-41d3-9a0c-0305e82c3301', { status: 'saving' })],
    })

    expect(view).toEqual({ kind: 'spinner' })
  })

  it('uses one spinner for a running job without a percent', () => {
    expect(viewOf({ toolRuns: [toolSource({ progress: null })] })).toEqual({ kind: 'spinner' })
  })

  it('uses one spinner for the Generate button, which has no percent', () => {
    expect(progressView({ phase: 'running', progress: null })).toEqual({ kind: 'spinner' })
  })
})

function progress(percent: number): GenerationRecord['progress'] {
  return { percent, queuePosition: null, waitingOn: null }
}

function upload(percent: number): GenerationRecord['submit'] {
  return { stage: 'uploading', progress: percent }
}
