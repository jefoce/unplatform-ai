import 'server-only'

import { randomInt, randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil, map } from 'lodash-es'

import { SEED_MAX } from '@/core/constants'
import { messageOf } from '@/core/errors'
import type { MlxRunChoice } from '@/core/mlx/model-variant'
import { MLX_MAX_RUN_MS } from '@/core/mlx/run-limits'
import type { MlxRunSettings } from '@/core/mlx/run-settings'
import type { UpaiJob, UpaiJobKind, UpaiJobStatus } from '@/core/protocol/upai'

import { removeTreeIn } from '../fs/remove-tree'
import { globalState } from '../global-state'
import { assertFfmpeg } from '../media/ffmpeg'
import { ENGINES_DIR } from '../paths'
import { createLimiter } from '../sync/limiter'
import { MLX_BIN_DIR, MLX_WORK_DIR as WORK_DIR } from './engine'
import { listInstalledModels, requireInstalledModel } from './installed-models'
import type { MlxReference } from './run-message'
import { runMlx } from './worker'

/** Path of a kind's jobs under the API root. */
export const JOB_ROUTES = {
  image: 'images/jobs',
  video: 'videos',
} satisfies Record<UpaiJobKind, string>

const FINAL: readonly UpaiJobStatus[] = ['completed', 'failed', 'cancelled', 'expired']

export interface MlxJob {
  id: string
  model: string
  kind: UpaiJobKind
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
  choice: MlxRunChoice
  settings: MlxRunSettings
  kind: UpaiJobKind
  prompt: string
  width: number
  height: number
  seed: number | null

  /** Length of a video, null for an image. */
  seconds: number | null
  images: readonly string[]

  /** Last frame of a video. */
  endImage: string | null

  /** Sound a video is made to. */
  audio: string | null

  /** Files the prompt of a video names. */
  references: readonly MlxReference[]
}

const jobs = globalState('mlxJobs', () => {
  return new Map<string, MlxJob>()
})

const limiter = createLimiter('mlxRun', 1)

const EXTENSIONS = { image: 'png', video: 'mp4' } satisfies Record<UpaiJobKind, string>

/** A job as the protocol names it: its kind picks the route and the file type. */
export type MlxJobRef = Pick<MlxJob, 'id' | 'kind'>

export function mlxJobFile(job: MlxJobRef): string {
  return path.join(WORK_DIR, `${job.id}.${EXTENSIONS[job.kind]}`)
}

export function mlxUploadFile(sha256: string): string {
  return path.join(WORK_DIR, `upload-${sha256}`)
}

/** Jobs live in memory, so files of an earlier session have no owner. */
export async function resetMlxWorkDir(): Promise<void> {
  await removeTreeIn({ root: ENGINES_DIR, dir: WORK_DIR })
  await fs.mkdir(MLX_BIN_DIR, { recursive: true, mode: 0o700 })

  // The video runtime looks for a program named ffmpeg. This gives it the app's own.
  await fs.symlink(assertFfmpeg().path, path.join(MLX_BIN_DIR, 'ffmpeg'))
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
    kind: params.kind,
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

export function cancelAllMlxJobs(): void {
  for (const job of jobs.values()) {
    cancelMlxJob(job)
  }
}

/** A LoRA can be deleted while the run that needs it waits. */
async function assertLoras(choice: MlxRunChoice): Promise<void> {
  const ids = new Set(map(await listInstalledModels(), 'id'))

  const isMissing = choice.loras.some((lora) => {
    return !ids.has(lora.model.id)
  })

  if (isMissing) {
    throw new Error('Input: A LoRA of this run was deleted while it waited.')
  }
}

export async function deleteMlxJob(job: MlxJob): Promise<void> {
  jobs.delete(job.id)
  await fs.rm(mlxJobFile(job), { force: true })
}

async function runJob(job: MlxJob, params: CreateMlxJobParams): Promise<void> {
  if (isMlxJobFinal(job)) {
    return
  }

  job.status = 'in_progress'
  job.startedAt = new Date().toISOString()

  const limit = AbortSignal.timeout(MLX_MAX_RUN_MS)

  try {
    await assertLoras(params.choice)

    await runMlx({
      ...params,
      model: await requireInstalledModel(job.model),
      jobId: job.id,
      seed: job.seed,
      output: mlxJobFile(job),
      signal: AbortSignal.any([job.controller.signal, limit]),
      onProgress: (percent) => {
        job.percent = percent
      },
    })

    finish(job, 'completed')
  } catch (error) {
    if (!isMlxJobFinal(job)) {
      // The prefix picks the error text. Other servers of this protocol run ComfyUI.
      job.error = `MLX: ${runErrorOf(error, limit)}`
      finish(job, 'failed')
    }

    // What a stopped run wrote so far is of no use.
    await fs.rm(mlxJobFile(job), { force: true })
  }
}

function runErrorOf(error: unknown, limit: AbortSignal): string {
  if (limit.aborted) {
    return 'The run took longer than 6 hours, so the app stopped it. Try a smaller size.'
  }

  return messageOf(error, 'The run failed')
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
  const url = `${origin}/upai/api/v1/${JOB_ROUTES[job.kind]}/${job.id}/content?index=0`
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
    kind: job.kind,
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
