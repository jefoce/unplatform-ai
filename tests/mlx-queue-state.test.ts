import { describe, expect, it, vi } from 'vitest'

import { activeLimitFor } from '@/core/active-runs'
import { MLX_ENDPOINT_ID } from '@/core/endpoints'
import type { GenerationRecord } from '@/core/schemas/generation-record'
import type { ImageRecord } from '@/core/schemas/image-record'
import { STATUS_HELP, STATUS_HELP_KEYS } from '@/core/status-help'
import { localStatusHelp } from '@/core/status-help-local'
import { imageEntry } from '@/features/history/list/image-job-entry'
import { buildJobEntries } from '@/features/history/list/jobs-model'
import { imageStatusView } from '@/features/history/status/image-status-view'
import { imageItems } from '@/lib/feed/image-items'
import { getMaxRunning } from '@/server/health/endpoint-capacity'
import {
  customImageProgressOf,
  noteCustomImageProgress,
  trackCustomImageJob,
  untrackCustomImageJob,
} from '@/server/providers/custom/image-jobs'

import { required } from './helpers/required'

vi.mock('server-only', () => {
  return {}
})

const PRESET = 'custom.mlx.some-model'

function image(id: string, createdAt: string, progress: Partial<ImageRecord>): ImageRecord {
  return {
    id,
    status: 'saving',
    provider: 'custom',
    createdAt,
    updatedAt: createdAt,
    preset: { title: 'Model' },
    input: { presetId: PRESET, prompt: 'a cat', count: 1, aspectRatio: '1:1', references: [] },
    outputs: [{ id: `${id}-0`, index: 0, status: 'pending' }],
    cost: {},
    ...progress,
  } as unknown as ImageRecord
}

function video(id: string, createdAt: string, ahead: number | null): GenerationRecord {
  const isWaiting = ahead !== null

  return {
    id,
    status: isWaiting ? 'pending' : 'in_progress',
    provider: 'custom',
    createdAt,
    updatedAt: createdAt,
    preset: { title: 'Video' },
    input: { presetId: PRESET, prompt: 'a dog', frames: {}, references: [] },
    progress: { percent: 0, queuePosition: ahead, waitingOn: isWaiting ? 'pack_queue' : null },
    cost: {},
  } as unknown as GenerationRecord
}

const cancel = () => {
  return Promise.resolve(true)
}

function report(jobId: string, percent: number, queueAhead: number | null) {
  trackCustomImageJob({ jobId, recordId: 'record', cancel })
  noteCustomImageProgress(jobId, { percent, queueAhead })
}

describe('mlx queue', () => {
  it('hands every run to the engine, whose own queue keeps the order', () => {
    expect(getMaxRunning(MLX_ENDPOINT_ID)).toBeGreaterThan(100)
    expect(getMaxRunning('someone-else')).toBe(1)
  })

  it('counts local and cloud runs apart', () => {
    const local = { input: { presetId: PRESET } }
    const cloud = { input: { presetId: 'wan-3' } }
    const active = [local, local, local, local, cloud]

    expect(activeLimitFor({ presetId: 'wan-3', active, cloudMax: 4 })).toEqual({ count: 1, max: 4 })
    expect(activeLimitFor({ presetId: PRESET, active, cloudMax: 4 }).count).toBe(4)
    expect(activeLimitFor({ presetId: PRESET, active, cloudMax: 4 }).max).toBeGreaterThan(4)
  })

  it('shows an image as running once one of its jobs runs', () => {
    report('a', 0, 3)
    report('b', 0, 4)
    expect(customImageProgressOf('record')).toEqual({ percent: 0, queueAhead: 3 })

    report('a', 40, null)
    expect(customImageProgressOf('record')).toEqual({ percent: 40, queueAhead: null })

    untrackCustomImageJob('a')
    untrackCustomImageJob('b')
    expect(customImageProgressOf('record')).toBeNull()
  })

  it('has one running item, and one line for images and videos', () => {
    const entries = buildJobEntries({
      sources: {
        videoRecords: [
          video('v1', '2026-01-01T00:00:01Z', null),
          video('v2', '2026-01-01T00:00:03Z', 2),
        ],
        imageRecords: [image('i1', '2026-01-01T00:00:02Z', { queueAhead: 1 })],
        toolRuns: [],
        downloads: [],
      },
    })

    const running = entries.filter((entry) => {
      return entry.group === 'running'
    })

    const places = Object.fromEntries(
      entries.map((entry) => {
        return [entry.id, entry.queuePosition]
      }),
    )

    expect(running).toHaveLength(1)
    expect(places).toEqual({ 'video:v1': null, 'image:i1': 1, 'video:v2': 2 })
  })

  it('names the state on the image card', () => {
    const waiting = image('i1', '2026-01-01T00:00:02Z', { queueAhead: 2 })
    const running = image('i1', '2026-01-01T00:00:02Z', { runPercent: 30 })
    const view = imageStatusView(required(imageItems(waiting)[0], 'item'))

    expect(view.label).toBe('In queue, 2 ahead')
    expect(imageStatusView(required(imageItems(running)[0], 'item')).label).toBe('Generating 30%')
    expect(view.progressPhase).toBe('waiting')
    expect(view.canStop).toBe(true)
    expect(view.help.charged).toContain('runs on your Mac')
    expect(imageEntry(waiting)?.statusText).toBe('In queue')
    expect(imageEntry(running)?.statusText).toBe('Generating')
    expect(imageEntry(running)?.progress).toBe(30)
  })

  it('never mentions ComfyUI for a local run', () => {
    for (const key of STATUS_HELP_KEYS) {
      const help = localStatusHelp(STATUS_HELP[key], { key, isLocal: true })

      expect(Object.values(help).join(' ')).not.toMatch(/ComfyUI|OpenRouter/)
    }
  })
})
