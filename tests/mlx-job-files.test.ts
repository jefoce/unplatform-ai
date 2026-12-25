import fs from 'node:fs/promises'
import path from 'node:path'

import { beforeEach, describe, expect, it, vi } from 'vitest'

import { MLX_WORK_DIR } from '@/server/mlx/engine'
import {
  createWorkerTempDir,
  type FinishedMlxJob,
  keepFinishedJob,
  mlxJobFile,
} from '@/server/mlx/job-files'
import { findMlxJob, isMlxJobFinal, restoreMlxJobs } from '@/server/mlx/jobs'

vi.mock('@/server/media/ffmpeg', () => {
  return {
    assertFfmpeg: () => {
      return { path: '/usr/bin/true' }
    },
  }
})

const DAY_MS = 86_400_000

function clip(id: string, ageDays = 0): FinishedMlxJob {
  const finishedAt = new Date(Date.now() - ageDays * DAY_MS).toISOString()

  return {
    id,
    model: 'owner-model',
    kind: 'video',
    seed: 7,
    createdAt: finishedAt,
    startedAt: finishedAt,
    finishedAt,
  }
}

const FRESH = clip('11111111-1111-4111-8111-111111111111')
const OLD = clip('22222222-2222-4222-8222-222222222222', 9)
const LOST = clip('33333333-3333-4333-8333-333333333333')
const LEFTOVER = path.join(MLX_WORK_DIR, '44444444-4444-4444-8444-444444444444.mp4')

async function filesLeft(): Promise<string[]> {
  return (await fs.readdir(MLX_WORK_DIR)).toSorted()
}

describe('mlx results after a restart', () => {
  beforeEach(async () => {
    await fs.mkdir(MLX_WORK_DIR, { recursive: true })

    for (const job of [FRESH, OLD]) {
      await fs.writeFile(mlxJobFile(job), 'clip')
      await keepFinishedJob(job)
    }

    // Its clip is gone, so there is nothing to hand over.
    await keepFinishedJob(LOST)
    await fs.writeFile(LEFTOVER, 'half a clip')
    await fs.writeFile(path.join(MLX_WORK_DIR, 'broken.done.json'), '{')
    await fs.writeFile(path.join(createWorkerTempDir(), 'track.wav'), 'sound of a stopped run')
  })

  it('hands over a finished clip nobody saved, and removes everything else', async () => {
    await restoreMlxJobs()

    const job = findMlxJob(FRESH.id)

    expect(job).toMatchObject({ status: 'completed', percent: 100, model: 'owner-model', seed: 7 })
    expect(job !== null && isMlxJobFinal(job)).toBe(true)
    expect(findMlxJob(OLD.id)).toBeNull()
    expect(findMlxJob(LOST.id)).toBeNull()
    expect(await filesLeft()).toEqual([`${FRESH.id}.done.json`, `${FRESH.id}.mp4`, 'bin'])

    // A second start finds the same.
    await restoreMlxJobs()
    expect(await filesLeft()).toHaveLength(3)
  })
})
