import { isNil } from 'lodash-es'
import { describe, expect, it } from 'vitest'

import type { EditVersion } from '@/core/schemas/edit-stack'
import {
  detailsCreatedAt,
  generationRunSeconds,
  toolRunSeconds,
  versionRunSource,
  videoTimeDisplay,
} from '@/features/history/details/details-time'
import { formatClock } from '@/lib/format'

import { storedRecord } from './helpers/stored-record'

function versionOf(durationSec?: number): EditVersion {
  const base: EditVersion = {
    id: 'version-two',
    parentId: 'version-one',
    toolId: 'tool-run',
    file: 'version-two.mp4',
    width: 1280,
    height: 704,
    hasAlpha: false,
    label: 'Smooth motion',
    createdAt: '2026-12-16T03:15:00.000Z',
    status: 'completed',
  }

  if (isNil(durationSec)) {
    return base
  }

  return { ...base, durationSec }
}

const TOOL_META = {
  role: 'smooth_motion' as const,
  engine: 'builtin' as const,
  label: 'Smooth motion',
  inputs: { mode: '2x' as const },
}

const RUN_DONE = {
  status: 'completed' as const,
  createdAt: '2026-12-16T12:24:52.000Z',
  startedAt: '2026-12-16T12:24:52.000Z',
  updatedAt: '2026-12-16T12:26:59.000Z',
}

const JOB = {
  id: 'job-1',
  submittedAt: '2026-12-15T16:04:20.000Z',
  completedAt: '2026-12-15T16:06:16.000Z',
}

describe('details video time', () => {
  it('formats durations as m:ss', () => {
    expect(formatClock(16)).toBe('0:16')
    expect(formatClock(671.4)).toBe('11:11')
  })

  it('shows how long the original generation took, not the clip length', () => {
    const record = storedRecord('gen-time', {
      createdAt: '2026-12-15T16:04:00.000Z',
      updatedAt: '2026-12-16T03:15:00.000Z',
      job: JOB,
    })

    expect(videoTimeDisplay({ record, version: null, now: null })).toEqual({
      kind: 'done',
      text: '2:16',
    })
  })

  it('ignores updatedAt moved by later tool runs', () => {
    const record = storedRecord('gen-later-edit', {
      createdAt: '2026-12-15T16:04:00.000Z',
      updatedAt: '2026-12-16T14:26:00.000Z',
      job: JOB,
    })

    expect(generationRunSeconds(record)).toBe(136)
  })

  it('shows the tool run time for a viewed tool version', () => {
    const record = storedRecord('tool-version', { job: JOB })
    const version = versionOf(16)

    expect(versionRunSource(record, version)).toEqual({ kind: 'tool', toolId: 'tool-run' })

    expect(videoTimeDisplay({ record, version, now: null, run: RUN_DONE })).toEqual({
      kind: 'done',
      text: '2:07',
    })
  })

  it('reads a tool-made record original from the run that saved it', () => {
    const record = storedRecord('tool-made', { tool: TOOL_META })

    expect(versionRunSource(record, null)).toEqual({ kind: 'saved-tool', recordId: 'tool-made' })
    expect(videoTimeDisplay({ record, version: null, now: null, run: RUN_DONE })?.text).toBe('2:07')
  })

  it('shows no time while the tool run is unknown or failed', () => {
    const record = storedRecord('tool-unknown', { job: JOB })

    expect(videoTimeDisplay({ record, version: versionOf(16), now: null })).toBeNull()
    expect(toolRunSeconds({ ...RUN_DONE, status: 'failed' })).toBeNull()
  })

  it('labels a live run time as a run', () => {
    const record = storedRecord('active-run', {
      createdAt: '2026-12-16T03:15:00.000Z',
      updatedAt: '2026-12-16T03:15:00.000Z',
      status: 'in_progress',
      output: undefined,
    })

    const now = new Date('2026-12-16T03:16:15.000Z').getTime()

    expect(videoTimeDisplay({ record, version: null, now })).toEqual({
      kind: 'run',
      text: 'Run 1:15',
    })
  })
})

describe('detailsCreatedAt', () => {
  const firstRun = '2026-12-10T09:00:00.000Z'

  it('shows the viewed version time, not the first generation', () => {
    expect(detailsCreatedAt(firstRun, versionOf(16))).toBe('2026-12-16T03:15:00.000Z')
  })

  it('falls back to the first generation without a viewed version', () => {
    expect(detailsCreatedAt(firstRun, null)).toBe(firstRun)
  })
})
