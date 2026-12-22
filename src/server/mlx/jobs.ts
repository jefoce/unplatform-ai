import 'server-only'

import { randomInt, randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'

import { SEED_MAX } from '@/core/constants'
import { messageOf } from '@/core/errors'
import type { UpaiJob, UpaiJobStatus } from '@/core/protocol/upai'

import { removeTreeIn } from '../fs/remove-tree'
import { globalState } from '../global-state'
import { ENGINES_DIR } from '../paths'
import { createLimiter } from '../sync/limiter'
import { requireInstalledModel } from './installed-models'
import { runMlxImage } from './worker'

/** Results and uploads of this session. The app copies a result into History at once. */
const WORK_DIR = path.join(ENGINES_DIR, 'mlx-work')

const FINAL: readonly UpaiJobStatus[] = ['completed', 'failed', 'cancelled', 'expired']

export interface MlxJob {
  id: string
  model: string
  status: UpaiJobStatus
  percent: number
  seed: number
  error: string | null
  createdAt: string
  startedAt: string | null
  finishedAt: string | null
  controller: AbortController
}

interface CreateMlxJobParams {
  model: string
  prompt: string
  width: number
  height: number
  seed: number | null
  images: readonly string[]
}

const jobs = globalState('mlxJobs', () => {
  return new Map<string, MlxJob>()
})

const limiter = createLimiter('mlxRun', 1)

export function mlxJobFile(id: string): string {
  return path.join(WORK_DIR, `${id}.png`)
}

export function mlxUploadFile(sha256: string): string {
  return path.join(WORK_DIR, `upload-${sha256}`)
}

/** Jobs live in memory, so files of an earlier session have no owner. */
export async function resetMlxWorkDir(): Promise<void> {
  await removeTreeIn({ root: ENGINES_DIR, dir: WORK_DIR })
  await fs.mkdir(WORK_DIR, { recursive: true, mode: 0o700 })
}

export function findMlxJob(id: string): MlxJob | null {
  return jobs.get(id) ?? null
}

export function isMlxJobFinal(job: MlxJob): boolean {
  return FINAL.includes(job.status)
}

export function createMlxJob(params: CreateMlxJobParams): MlxJob {
  const job: MlxJob = {
    id: randomUUID(),
    model: params.model,
    status: 'pending',
    percent: 0,
    seed: params.seed ?? randomInt(SEED_MAX),
    error: null,
    createdAt: new Date().toISOString(),
    startedAt: null,
    finishedAt: null,
    controller: new AbortController(),
  }

  jobs.set(job.id, job)

  void limiter.run(() => {
    return runJob(job, params)
  })

  return job
}

export function cancelMlxJob(job: MlxJob): void {
  if (isMlxJobFinal(job)) {
    return
  }

  finish(job, 'cancelled')
  job.controller.abort()
}

export function cancelMlxJobsOf(modelId: string): void {
  for (const job of jobs.values()) {
    if (job.model === modelId) {
      cancelMlxJob(job)
    }
  }
}

export async function deleteMlxJob(job: MlxJob): Promise<void> {
  jobs.delete(job.id)
  await fs.rm(mlxJobFile(job.id), { force: true })
}

async function runJob(job: MlxJob, params: CreateMlxJobParams): Promise<void> {
  if (isMlxJobFinal(job)) {
    return
  }

  job.status = 'in_progress'
  job.startedAt = new Date().toISOString()

  try {
    await runMlxImage({
      ...params,
      model: await requireInstalledModel(job.model),
      jobId: job.id,
      seed: job.seed,
      output: mlxJobFile(job.id),
      signal: job.controller.signal,
      onProgress: (percent) => {
        job.percent = percent
      },
    })

    finish(job, 'completed')
  } catch (error) {
    if (!isMlxJobFinal(job)) {
      job.error = messageOf(error, 'The run failed')
      finish(job, 'failed')
    }
  }
}

function finish(job: MlxJob, status: UpaiJobStatus): void {
  if (isMlxJobFinal(job)) {
    return
  }

  job.status = status
  job.finishedAt = new Date().toISOString()
}

/** Jobs ahead of a waiting one. */
function queuePosition(job: MlxJob): number | null {
  if (job.status !== 'pending') {
    return null
  }

  const waiting = Array.from(jobs.values()).filter((other) => {
    return !isMlxJobFinal(other)
  })

  return waiting.indexOf(job)
}

export function upaiJobOf(job: MlxJob, origin: string): UpaiJob {
  const isCompleted = job.status === 'completed'
  const url = `${origin}/upai/api/v1/images/jobs/${job.id}/content?index=0`
  const position = queuePosition(job)
  const percent = isCompleted ? 100 : job.percent
  const isWaiting = !isNil(position)
  const waitingOn = isWaiting ? 'pack_queue' : null
  let urls: string[] | null = null

  if (isCompleted) {
    urls = [url]
  }

  return {
    id: job.id,
    kind: 'image',
    model: job.model,
    status: job.status,
    progress: {
      percent,
      queue_position: position,
      waiting_on: waitingOn,
    },
    seed: job.seed,
    urls,
    error: job.error,
    usage: { cost: 0 },
    created_at: job.createdAt,
    started_at: job.startedAt,
    finished_at: job.finishedAt,
    expires_at: null,
  }
}
