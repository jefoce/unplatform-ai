// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { ModelInstallView } from '@/core/models/model-types'
import type { GenerationRecord } from '@/core/schemas/generation-record'
import { TOOL_STOPPED_MESSAGE } from '@/core/tools/tool-types'
import type { ToolRunView } from '@/features/tools/tool-run-status'

import type { JobEntry, JobSources, ToolJobSource } from '../src/features/history/list/job-types'
import { buildJobEntries } from '../src/features/history/list/jobs-model'
import { JobsPopover } from '../src/features/history/list/JobsPopover'
import { JobsTrigger } from '../src/features/history/list/JobsTrigger'
import { record } from './helpers/history'

function video(id: string, overrides: Partial<GenerationRecord> = {}): GenerationRecord {
  return { ...record(id), ...overrides }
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

const noop = () => {}

afterEach(() => {
  cleanup()
})

describe('JobsPopover', () => {
  it('cancels a waiting tool and a downloading model', () => {
    const entries = build({ toolRuns: [toolSource()], downloads: [DOWNLOAD] })
    const onCancel = vi.fn()

    render(<JobsPopover entries={entries} onOpen={noop} onCancel={onCancel} onRetry={noop} />)

    fireEvent.click(screen.getByRole('button', { name: 'Cancel Upscale' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cancel RealESR' }))

    expect(onCancel).toHaveBeenCalledTimes(2)
    expect(onCancel.mock.calls[0]?.[0]?.cancel).toEqual({ kind: 'tool', runId: 'run-one' })

    expect(onCancel.mock.calls[1]?.[0]?.cancel).toEqual({
      kind: 'download',
      modelId: 'realesr-x4v3',
    })
  })

  it('keeps an app-closed tool run with Run again and dismiss', () => {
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

    const onRetry = vi.fn()
    const onCancel = vi.fn()

    render(<JobsPopover entries={entries} onOpen={noop} onCancel={onCancel} onRetry={onRetry} />)

    expect(screen.getByText(TOOL_STOPPED_MESSAGE)).not.toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Run again Upscale' }))

    expect(onRetry).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByRole('button', { name: 'Dismiss Upscale' }))

    expect(onCancel.mock.calls[0]?.[0]?.cancel).toEqual({
      kind: 'tool-dismiss',
      runId: 'run-one',
    })
  })

  it('shows the queue position of a waiting job', () => {
    const entries = build({
      videoRecords: [
        video('v1', { status: 'pending', createdAt: '2026-01-01T00:00:00.000Z' }),
        video('v2', { status: 'pending', createdAt: '2026-01-01T00:01:00.000Z' }),
      ],
    })

    render(<JobsPopover entries={entries} onOpen={noop} onCancel={noop} onRetry={noop} />)

    expect(screen.getByText(/1st in queue/)).not.toBeNull()
    expect(screen.getByText(/2nd in queue/)).not.toBeNull()
  })

  it('shows nothing running when there are no jobs', () => {
    const view = render(<JobsPopover entries={[]} onOpen={noop} onCancel={noop} onRetry={noop} />)

    expect(screen.getByText('Nothing running')).not.toBeNull()
    expect(screen.queryByText('No running tools')).toBeNull()

    const popover = view.container.querySelector('[data-jobs-popover]')

    expect(popover?.className).toContain('w-full')
    expect(popover?.hasAttribute('data-jobs-empty')).toBe(true)
  })

  it('opens the card of the picked row', () => {
    const entries = build({
      videoRecords: [video('v1', { status: 'in_progress' })],
    })

    const onOpen = vi.fn()

    const view = render(
      <JobsPopover entries={entries} onOpen={onOpen} onCancel={noop} onRetry={noop} />,
    )

    const popover = view.container.querySelector('[data-jobs-popover]')

    expect(popover?.className).toContain('w-full')

    fireEvent.click(screen.getByText('Seedance'))

    expect(onOpen).toHaveBeenCalledTimes(1)

    expect(onOpen.mock.calls[0]?.[0]?.target).toEqual({
      kind: 'history',
      itemId: 'v1',
      recordKind: 'video',
    })
  })
})

describe('JobsTrigger', () => {
  it('shows a zero count when there is no job', () => {
    render(<JobsTrigger count={0} hasActive={false} />)

    expect(screen.getByRole('button', { name: '0 jobs' })).not.toBeNull()
  })

  it('shows the count inside the ring', () => {
    render(<JobsTrigger count={3} hasActive />)

    expect(screen.getByRole('button', { name: '3 jobs' })).not.toBeNull()
  })
})
