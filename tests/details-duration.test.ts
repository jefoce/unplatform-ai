import { isNil } from 'lodash-es'
import { describe, expect, it } from 'vitest'

import type { EditVersion } from '@/core/schemas/edit-stack'
import { detailsCreatedAt, videoTimeDisplay } from '@/features/history/details/details-info'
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

describe('details video time', () => {
  it('formats durations as m:ss', () => {
    expect(formatClock(16)).toBe('0:16')
    expect(formatClock(671.4)).toBe('11:11')
  })

  it('shows the generation media length rather than the wall time', () => {
    const record = storedRecord('gen-length', {
      createdAt: '2026-12-15T16:04:00.000Z',
      updatedAt: '2026-12-16T03:15:00.000Z',
      output: {
        video: 'gen.mp4',
        preview: 'gen.preview.png',
        width: 1280,
        height: 704,
        durationSec: 6,
        bytes: 100,
      },
    })

    expect(videoTimeDisplay({ record, version: null, now: null })).toEqual({
      kind: 'media',
      text: '0:06',
    })
  })

  it('shows the viewed tool version length', () => {
    const record = storedRecord('tool-length', {
      createdAt: '2026-12-15T16:04:00.000Z',
      updatedAt: '2026-12-16T03:15:00.000Z',
      tool: TOOL_META,
    })

    expect(videoTimeDisplay({ record, version: versionOf(16), now: null })).toEqual({
      kind: 'media',
      text: '0:16',
    })
  })

  it('ignores a failed child run updated time for the viewed version', () => {
    const record = storedRecord('tool-failed-child', {
      createdAt: '2026-12-15T16:04:00.000Z',
      updatedAt: '2026-12-16T14:26:00.000Z',
      tool: TOOL_META,
    })

    // The failed child run leaves updatedAt hours after the viewed version.
    expect(videoTimeDisplay({ record, version: versionOf(16), now: null })).toEqual({
      kind: 'media',
      text: '0:16',
    })
  })

  it('shows no duration for a viewed version without a recorded length', () => {
    const record = storedRecord('tool-version-no-length', {
      createdAt: '2026-12-15T16:04:00.000Z',
      updatedAt: '2026-12-16T03:15:00.000Z',
      output: {
        video: 'gen.mp4',
        preview: 'gen.preview.png',
        width: 1280,
        height: 704,
        durationSec: 6,
        bytes: 100,
      },
      tool: TOOL_META,
    })

    expect(videoTimeDisplay({ record, version: versionOf(), now: null })).toBeNull()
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
