import 'server-only'

import { randomUUID } from 'node:crypto'

import { isNil } from 'lodash-es'

import type { UpaiJobKind, UpaiJobStatus, UpaiWaitingOn } from '@/core/protocol/upai'
import type { DemoTimeline } from '@/core/schemas/demo-fixtures'

import { globalState } from '../../global-state'
import type { JobRef } from '../types'
import { customMockFixtures } from './custom-fixtures'
import { finishOf, percentAt, waitedMs } from './custom-job-timeline'

interface CustomMockJob {
  id: string
  instanceId: string
  kind: UpaiJobKind
  modelId: string
  prompt: string
  startedAt: number
  cancelledAt: number | null
  fixture: string | null
  timeline: DemoTimeline | null
}

export interface StartCustomMockJobParams {
  instanceId: string
  kind: UpaiJobKind
  modelId: string
  prompt: string
  startedAt?: number
  fixture?: string | null
  timeline?: DemoTimeline | null
}

export interface StartedCustomMockJob {
  jobId: string
  submittedAt: string
}

export interface CustomMockJobSnapshot {
  status: UpaiJobStatus
  percent: number
  node: string | null
  queuePosition: number | null
  waitingOn: UpaiWaitingOn | null
  error: string | null
  urls: readonly string[] | null
  usageCost: number
  expiresAt: number | null
  fixture: string | null
}

const jobs = globalState<Map<string, CustomMockJob>>('customMockJobs', () => {
  return new Map()
})

export function startCustomMockJob(params: StartCustomMockJobParams): StartedCustomMockJob {
  const { instanceId, kind, modelId, prompt, startedAt = Date.now() } = params
  const jobId = randomUUID()

  jobs.set(jobId, {
    id: jobId,
    instanceId,
    kind,
    modelId,
    prompt,
    startedAt,
    cancelledAt: null,
    fixture: params.fixture ?? null,
    timeline: params.timeline ?? null,
  })

  return { jobId, submittedAt: new Date(startedAt).toISOString() }
}

export function cancelCustomMockJob(job: JobRef): void {
  const stored = jobs.get(job.jobId)

  if (isNil(stored) || !isNil(stored.cancelledAt)) {
    return
  }

  stored.cancelledAt = Math.max(Date.now(), stored.startedAt)
}

export function customMockJobSnapshot(job: JobRef): CustomMockJobSnapshot {
  const stored = jobs.get(job.jobId) ?? restoredJob(job)
  const elapsed = Date.now() - stored.startedAt
  const pendingMs = waitedMs(stored)

  if (!isNil(stored.cancelledAt)) {
    return withFixture(cancelledSnapshot(stored), stored)
  }

  if (elapsed < pendingMs) {
    return withFixture(pendingSnapshot(stored), stored)
  }

  const finish = finishOf(stored)

  if (elapsed >= finish) {
    return withFixture(doneSnapshot(stored), stored)
  }

  return withFixture(runningSnapshot({ job: stored, elapsed, finish }), stored)
}

function withFixture(snapshot: CustomMockJobSnapshot, job: CustomMockJob): CustomMockJobSnapshot {
  return { ...snapshot, fixture: job.fixture }
}

function restoredJob(job: JobRef): CustomMockJob {
  const parsed = Date.parse(job.submittedAt)
  let startedAt = Date.now()

  if (Number.isFinite(parsed)) {
    startedAt = parsed
  }

  return {
    id: job.jobId,
    instanceId: 'restored',
    kind: 'video',
    modelId: '',
    prompt: '',
    startedAt,
    cancelledAt: null,
    fixture: null,
    timeline: null,
  }
}

function pendingSnapshot(job: CustomMockJob): CustomMockJobSnapshot {
  const fixtures = customMockFixtures()
  const isBusy = job.prompt.includes('[busy]')
  const fixturePosition = fixtures.jobs.pending.progress?.queue_position ?? 0
  const queuePosition = isBusy ? 1 : fixturePosition
  const waitingOn = isBusy ? 'comfyui_busy' : 'pack_queue'

  return {
    status: 'pending',
    percent: 0,
    node: null,
    queuePosition,
    waitingOn,
    error: null,
    urls: null,
    usageCost: 0,
    expiresAt: null,
    fixture: null,
  }
}

interface RunningSnapshotParams {
  job: CustomMockJob
  elapsed: number
  finish: number
}

function runningSnapshot(params: RunningSnapshotParams): CustomMockJobSnapshot {
  const { job, elapsed, finish } = params
  const percent = percentAt({ job, elapsed, finish })

  return {
    status: 'in_progress',
    percent,
    node: samplerNode(),
    queuePosition: null,
    waitingOn: null,
    error: null,
    urls: null,
    usageCost: 0,
    expiresAt: null,
    fixture: null,
  }
}

function doneSnapshot(job: CustomMockJob): CustomMockJobSnapshot {
  const fixtures = customMockFixtures()

  if (job.prompt.includes('[fail]')) {
    return {
      status: 'failed',
      percent: fixtures.jobs.failed.progress?.percent ?? 50,
      node: samplerNode(),
      queuePosition: null,
      waitingOn: null,
      error: fixtures.jobs.failed.error ?? 'MockSampler: simulated failure',
      urls: null,
      usageCost: 0,
      expiresAt: null,
      fixture: null,
    }
  }

  return {
    status: 'completed',
    percent: 100,
    node: samplerNode(),
    queuePosition: null,
    waitingOn: null,
    error: null,
    urls: completedUrls(job.id),
    usageCost: fixtures.jobs.completed.usage.cost,
    expiresAt: null,
    fixture: null,
  }
}

function cancelledSnapshot(job: CustomMockJob): CustomMockJobSnapshot {
  const cancelElapsed = (job.cancelledAt ?? job.startedAt) - job.startedAt
  const isQueued = cancelElapsed < waitedMs(job)
  let percent = 0
  let node: string | null = null

  if (!isQueued) {
    percent = percentAt({ job, elapsed: cancelElapsed, finish: finishOf(job) })
    node = samplerNode()
  }

  return {
    status: 'cancelled',
    percent,
    node,
    queuePosition: null,
    waitingOn: null,
    error: null,
    urls: null,
    usageCost: 0,
    expiresAt: null,
    fixture: null,
  }
}

function samplerNode(): string {
  return customMockFixtures().jobs.inProgress.progress?.node ?? 'MockSampler'
}

function completedUrls(jobId: string): readonly string[] | null {
  const job = customMockFixtures().jobs.completed
  const [template] = job.urls ?? []

  if (isNil(template)) {
    return null
  }

  return [template.replace(job.id, jobId)]
}
