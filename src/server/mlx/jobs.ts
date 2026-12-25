import 'server-only'

import { randomInt, randomUUID } from 'node:crypto'

import { isEmpty, isNil, map } from 'lodash-es'

import { SEED_MAX } from '@/core/constants'
import { messageOf } from '@/core/errors'
import type { MlxInstalledModel } from '@/core/mlx/installed-model'
import type { MlxRunChoice } from '@/core/mlx/model-variant'
import { MLX_MAX_RUN_MS } from '@/core/mlx/run-limits'
import type { MlxRunSettings } from '@/core/mlx/run-settings'
import type { UpaiJob, UpaiJobKind, UpaiJobStatus } from '@/core/protocol/upai'

import { globalState } from '../global-state'
import { createLimiter } from '../sync/limiter'
import { listInstalledModels } from './installed-models'
import { keepFinishedJob, mlxJobFile, removeJobFiles, resetMlxWorkDir } from './job-files'
import type { MlxReference } from './run-message'
import { runMlx } from './worker'

/** Path of a kind's jobs under the API root. */
export const JOB_ROUTES = {
  image: 'images/jobs',
  video: 'videos',
} satisfies Record<UpaiJobKind, string>

/** How long a result stays after the app fetched it. */
const RELEASE_AFTER_MS = 10 * 60_000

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
  choice: MlxRunChoice

  /** As it was when the run was made. A later edit is for later runs. */
  model: MlxInstalledModel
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

/** Results of an earlier session that the app had no time to save. */
export async function restoreMlxJobs(): Promise<void> {
  for (const finished of await resetMlxWorkDir()) {
    jobs.set(finished.id, {
      ...finished,
      status: 'completed',
      percent: 100,
      error: null,
      controller: new AbortController(),
    })
  }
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
    model: params.model.id,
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

/** Ends a run without asking the local server. False when it had already finished or failed. */
export function stopMlxJob(id: string): boolean {
  const job = findMlxJob(id)

  if (isNil(job)) {
    return true
  }

  cancelMlxJob(job)

  return job.status === 'cancelled'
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

/** A LoRA or an add-on can be deleted while the run that needs it waits. */
async function assertInstalled(params: CreateMlxJobParams): Promise<void> {
  const { model, choice } = params
  const ids = new Set(map(await listInstalledModels(), 'id'))

  const needed = [
    model,
    ...choice.addOns,
    ...choice.loras.map((lora) => {
      return lora.model
    }),
  ]

  const missing = needed.find((item) => {
    return !ids.has(item.id)
  })

  if (!isNil(missing)) {
    throw new Error(`Input: ${missing.name} was deleted while this run waited.`)
  }
}

export async function deleteMlxJob(job: MlxJob): Promise<void> {
  jobs.delete(job.id)
  await removeJobFiles(job)
}

/** The app has its own copy now. The wait leaves room for a second try. */
export function releaseMlxJob(job: MlxJob): void {
  const timer = setTimeout(() => {
    void deleteMlxJob(job).catch((error: unknown) => {
      console.error('[mlx] a delivered result was not removed', messageOf(error, 'unknown'))
    })
  }, RELEASE_AFTER_MS)

  timer.unref()
}

async function runJob(job: MlxJob, params: CreateMlxJobParams): Promise<void> {
  if (isMlxJobFinal(job)) {
    return
  }

  job.status = 'in_progress'
  job.startedAt = new Date().toISOString()

  const limit = AbortSignal.timeout(MLX_MAX_RUN_MS)

  try {
    await assertInstalled(params)

    const { images, references } = params
    const isEdit = params.kind === 'image' && !isEmpty(images)

    await runMlx({
      ...params,
      hasReferences: isEdit || !isEmpty(references),
      jobId: job.id,
      seed: job.seed,
      output: mlxJobFile(job),
      signal: AbortSignal.any([job.controller.signal, limit]),
      onProgress: (percent) => {
        job.percent = percent
      },
    })

    finish(job, 'completed')
    await noteResult(job)
  } catch (error) {
    if (!isMlxJobFinal(job)) {
      // The prefix picks the error text. Other servers of this protocol run ComfyUI.
      job.error = `MLX: ${runErrorOf(error, limit)}`
      finish(job, 'failed')
    }

    // What a stopped run wrote so far is of no use.
    await removeJobFiles(job)
  }
}

/** An image is fetched at once. A clip took minutes or an hour, so it must outlive a restart. */
async function noteResult(job: MlxJob): Promise<void> {
  const { finishedAt } = job

  if (job.kind !== 'video' || isNil(finishedAt)) {
    return
  }

  await keepFinishedJob({ ...job, finishedAt }).catch((error: unknown) => {
    // The clip itself is there, and the app is about to fetch it.
    console.error('[mlx] a result was not noted', messageOf(error, 'unknown'))
  })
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
