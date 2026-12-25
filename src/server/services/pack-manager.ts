import 'server-only'

import { isNil } from 'lodash-es'
import { z } from 'zod'

import { isVersionAtLeast, PACK_ID, PACK_VERSION } from '@/core/api/pack-install'
import { MAX_JSON_BODY_BYTES, PACK_REQUEST_TIMEOUT_MS } from '@/core/constants'
import { UpaiHealthSchema } from '@/core/protocol/upai'

import { readCappedBody } from '../media/read-capped-body'

const CLIENT_ID = 'unplatform-ai'

const TaskStatusSchema = z.object({
  status_str: z.string(),
  messages: z.array(z.string()).default([]),
})

const TaskSchema = z.object({ status: TaskStatusSchema })

/** Manager answers with an empty record for a task that is not finished, or that it does not know. */
const HistorySchema = z.object({ history: z.union([TaskSchema, z.strictObject({})]) })

const QueueSchema = z.object({
  queue_running: z.array(z.unknown()),
  queue_pending: z.array(z.unknown()),
})

const ManagerStatusSchema = z.object({
  is_processing: z.boolean(),
  in_progress_count: z.number(),
  pending_count: z.number(),
})

/** Manager answers with a sentence like this for every security refusal. */
const REFUSED = /not allowed|security/i

interface Answer {
  status: number

  /** Null when the body was not asked for, too large or not JSON. */
  body: unknown
}

interface CallParams {
  url: string
  post?: unknown

  /** Reads the body, up to the app's JSON limit. */
  isRead?: boolean
}

/** One call to ComfyUI. Never carries the pack token. Null means nothing answered in time. */
async function call(params: CallParams): Promise<Answer | null> {
  const { url, post, isRead = false } = params

  const init: RequestInit = {
    redirect: 'error',
    cache: 'no-store',
    signal: AbortSignal.timeout(PACK_REQUEST_TIMEOUT_MS),
  }

  if (!isNil(post)) {
    init.method = 'POST'
    init.headers = { 'Content-Type': 'application/json' }
    init.body = JSON.stringify(post)
  }

  try {
    const response = await fetch(url, init)

    if (!isRead) {
      await response.body?.cancel()

      return { status: response.status, body: null }
    }

    return { status: response.status, body: await readJson(response) }
  } catch {
    return null
  }
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return JSON.parse((await readCappedBody(response, MAX_JSON_BODY_BYTES)).toString('utf8'))
  } catch {
    return null
  }
}

export type PackState =
  'ready' | 'lan-off' | 'token' | 'outdated' | 'incompatible' | 'missing' | 'unknown'

const STATE_BY_STATUS: Readonly<Partial<Record<number, PackState>>> = {
  401: 'token',
  403: 'lan-off',
  404: 'missing',
}

/** Asks our pack who it is. Only a clear 404 means it is not there. */
export async function packState(baseUrl: string): Promise<PackState> {
  const answer = await call({ url: `${baseUrl}/upai/api/v1/health`, isRead: true })

  if (answer?.status !== 200) {
    return STATE_BY_STATUS[answer?.status ?? 0] ?? 'unknown'
  }

  const health = UpaiHealthSchema.safeParse(answer.body)

  if (!health.success || health.data.implementation !== PACK_ID) {
    return 'incompatible'
  }

  if (!isVersionAtLeast(health.data.implementation_version, PACK_VERSION)) {
    return 'outdated'
  }

  return 'ready'
}

export async function isComfyRunning(baseUrl: string): Promise<boolean> {
  return (await call({ url: `${baseUrl}/system_stats` }))?.status === 200
}

export async function isManagerRunning(baseUrl: string): Promise<boolean> {
  return (await call({ url: `${baseUrl}/v2/manager/version` }))?.status === 200
}

/** `unclear` means nothing answered, so Manager may have the task or not. */
export type QueueOutcome = 'queued' | 'refused' | 'failed' | 'unclear'

function queueOutcome(answer: Answer | null): QueueOutcome {
  if (isNil(answer)) {
    return 'unclear'
  }

  if (answer.status === 403) {
    return 'refused'
  }

  // 201 means the worker was already running.
  if (answer.status === 200 || answer.status === 201) {
    return 'queued'
  }

  return 'failed'
}

export async function queueInstall(baseUrl: string, taskId: string): Promise<QueueOutcome> {
  const task = {
    ui_id: taskId,
    client_id: CLIENT_ID,
    kind: 'install',
    params: {
      id: PACK_ID,
      version: PACK_VERSION,
      selected_version: PACK_VERSION,
      mode: 'remote',
      channel: 'default',
    },
  }

  return queueOutcome(await call({ url: `${baseUrl}/v2/manager/queue/task`, post: task }))
}

/** Makes Manager work through its queue. Safe to repeat, it answers 201 when it already does. */
export async function startQueue(baseUrl: string): Promise<QueueOutcome> {
  return queueOutcome(await call({ url: `${baseUrl}/v2/manager/queue/start`, post: {} }))
}

/** True only when Manager clearly says that it has nothing to do. */
export async function isManagerIdle(baseUrl: string): Promise<boolean> {
  const answer = await call({ url: `${baseUrl}/v2/manager/queue/status`, isRead: true })
  const status = ManagerStatusSchema.safeParse(answer?.body)

  if (answer?.status !== 200 || !status.success) {
    return false
  }

  const {
    is_processing: isWorking,
    in_progress_count: active,
    pending_count: waiting,
  } = status.data

  return !isWorking && active === 0 && waiting === 0
}

/**
 * `unlisted` means Manager answered and has no result for the task.
 * `unclear` means the history could not be read, which says nothing about the task.
 */
export type TaskOutcome = 'installed' | 'refused' | 'failed' | 'unlisted' | 'unclear'

export async function installOutcome(baseUrl: string, taskId: string): Promise<TaskOutcome> {
  const answer = await call({
    url: `${baseUrl}/v2/manager/queue/history?ui_id=${taskId}`,
    isRead: true,
  })

  const answered = HistorySchema.safeParse(answer?.body)

  if (answer?.status !== 200 || !answered.success) {
    return 'unclear'
  }

  const { history } = answered.data

  if (!('status' in history)) {
    return 'unlisted'
  }

  const { status_str: state, messages } = history.status

  if (state === 'success') {
    return 'installed'
  }

  if (REFUSED.test(messages.join(' '))) {
    return 'refused'
  }

  return 'failed'
}

/** True only when ComfyUI clearly says that nothing runs or waits. */
export async function isComfyIdle(baseUrl: string): Promise<boolean> {
  const queue = QueueSchema.safeParse((await call({ url: `${baseUrl}/queue`, isRead: true }))?.body)

  return queue.success && queue.data.queue_running.length + queue.data.queue_pending.length === 0
}

/** ComfyUI replaces its own process, so a working restart drops this call without an answer. */
export async function requestRestart(baseUrl: string): Promise<boolean> {
  const answer = await call({ url: `${baseUrl}/v2/manager/reboot`, post: {} })

  return isNil(answer) || answer.status < 400
}
