import fs from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { type UpaiJob, UpaiJobSchema } from '../src/core/protocol/upai'
import {
  isProgressDue,
  progressPatchKey,
  TOOL_PROGRESS_WRITE_MS,
  toolProgressPatch,
} from '../src/server/jobs/tool-remote-progress'

const FIXTURES = path.join(process.cwd(), 'docs/protocol/upai-1/fixtures')

function jobWithProgress(progress: Record<string, unknown>): UpaiJob {
  return UpaiJobSchema.parse({
    id: '11111111-1111-4111-8111-111111111111',
    kind: 'image',
    model: 'sdxl-image',
    status: 'in_progress',
    progress,
    seed: null,
    urls: null,
    error: null,
    usage: { cost: 0 },
    created_at: '2026-11-05T12:00:00Z',
    started_at: '2026-11-05T12:00:01Z',
    finished_at: null,
    expires_at: null,
  })
}

describe('tool remote progress', () => {
  it('maps the recorded pack mask job progress', () => {
    const raw = JSON.parse(
      fs.readFileSync(path.join(FIXTURES, 'job-image-outputs-mask.json'), 'utf8'),
    )

    const job = UpaiJobSchema.parse(raw)

    expect(toolProgressPatch(job)).toEqual({
      progress: 100,
      queuePosition: undefined,
      waitingFor: undefined,
    })
  })

  it('maps a queue position and a waiting reason', () => {
    const job = jobWithProgress({ percent: 42, queue_position: 3, waiting_on: 'comfyui_busy' })

    expect(toolProgressPatch(job)).toEqual({
      progress: 42,
      queuePosition: 3,
      waitingFor: 'comfyui_busy',
    })
  })

  it('returns null without job progress', () => {
    const job = jobWithProgress({ percent: 0 })
    const withoutProgress = { ...job, progress: null }

    expect(toolProgressPatch(withoutProgress)).toBeNull()
  })

  it('throttles a write to one per window', () => {
    const first = toolProgressPatch(jobWithProgress({ percent: 10 }))
    const second = toolProgressPatch(jobWithProgress({ percent: 20 }))
    const firstKey = progressPatchKey(first)
    const secondKey = progressPatchKey(second)

    expect(firstKey).not.toBe(secondKey)

    expect(isProgressDue({ lastAt: 1_000, now: 1_500, lastKey: firstKey, key: secondKey })).toBe(
      false,
    )

    expect(
      isProgressDue({
        lastAt: 1_000,
        now: 1_000 + TOOL_PROGRESS_WRITE_MS,
        lastKey: firstKey,
        key: secondKey,
      }),
    ).toBe(true)
  })

  it('skips an unchanged progress', () => {
    const key = progressPatchKey(toolProgressPatch(jobWithProgress({ percent: 10 })))

    expect(isProgressDue({ lastAt: 0, now: 10_000, lastKey: key, key })).toBe(false)
  })
})
