import 'server-only'

import { isNil } from 'lodash-es'

import { messageOf } from '@/core/errors'
import { isOneOf } from '@/core/guards'
import type { ToolRecord } from '@/core/schemas/tool-record'
import {
  TOOL_ACTIVE_STATUSES,
  TOOL_CANCELLABLE_STATUSES,
  TOOL_USER_REASON,
} from '@/core/tools/tool-types'

import { globalState } from '../global-state'
import { getTool, listTools, updateTool } from '../repos/tools'
import { runWithEngineRecord } from '../tools/onnx/engine-context'
import { dropWaitingTool } from './tool-waiting'

export type ToolOutcome = 'done' | 'requeue'

export type ToolRunner = (id: string, signal: AbortSignal) => Promise<ToolOutcome>

export interface ToolQueueOptions {
  key: string
  load: (id: string) => Promise<ToolRecord | null>
  list: () => Promise<ToolRecord[]>
}

export interface ToolQueue {
  configure(run: ToolRunner | null): void
  start(id: string): Promise<void>
  resume(): Promise<void>
  cancel(id: string): Promise<void>
  stop(): void
  isOwned(id: string): boolean
  isStopped(): boolean
}

interface ToolQueueState {
  runner: ToolRunner | null
  controllers: Map<string, AbortController>
  stopped: boolean
}

function createState(): ToolQueueState {
  return { runner: null, controllers: new Map(), stopped: false }
}

async function failTool(id: string, error: unknown): Promise<void> {
  await updateTool(id, (record) => {
    if (!isOneOf(TOOL_ACTIVE_STATUSES, record.status)) {
      return null
    }

    return { ...record, status: 'failed', error: messageOf(error, 'Tool failed') }
  })
}

interface DropControllerParams {
  state: ToolQueueState
  id: string
  controller: AbortController
}

function dropController(params: DropControllerParams): void {
  const { state, id, controller } = params

  if (state.controllers.get(id) === controller) {
    state.controllers.delete(id)
  }
}

interface EnrollParams {
  state: ToolQueueState
  id: string
}

/**
 * Claims the id before any await, so a later start sees it owned and stops.
 */
function enroll(params: EnrollParams): AbortController | null {
  const { state, id } = params

  if (state.stopped || isNil(state.runner) || state.controllers.has(id)) {
    return null
  }

  const controller = new AbortController()

  state.controllers.set(id, controller)

  return controller
}

function cancelRecord(record: ToolRecord): ToolRecord | null {
  if (record.status === 'cancelled') {
    return { ...record, reason: TOOL_USER_REASON }
  }

  if (!isOneOf(TOOL_CANCELLABLE_STATUSES, record.status)) {
    return null
  }

  return {
    ...record,
    status: 'cancelled',
    reason: TOOL_USER_REASON,
    progress: undefined,
    etaSeconds: undefined,
    waitingFor: undefined,
    queuePosition: undefined,
  }
}

export function createToolQueue(options: ToolQueueOptions): ToolQueue {
  const state = globalState<ToolQueueState>(`toolQueue:${options.key}`, createState)

  async function activate(id: string, controller: AbortController): Promise<void> {
    let outcome: ToolOutcome = 'done'

    try {
      const runJob = () => {
        return state.runner?.(id, controller.signal)
      }

      outcome = (await runWithEngineRecord(id, runJob)) ?? 'done'
    } catch (error) {
      await failTool(id, error)
    } finally {
      dropController({ state, id, controller })
    }

    if (outcome === 'requeue') {
      await start(id)
    }
  }

  async function start(id: string): Promise<void> {
    const controller = enroll({ state, id })

    if (isNil(controller)) {
      return
    }

    let record: ToolRecord | null = null

    try {
      record = await options.load(id)
    } catch (error) {
      dropController({ state, id, controller })

      throw error
    }

    if (isNil(record) || !isOneOf(TOOL_ACTIVE_STATUSES, record.status)) {
      dropController({ state, id, controller })

      return
    }

    await activate(id, controller)
  }

  async function resume(): Promise<void> {
    const records = await options.list()

    await Promise.all(
      records.map((record) => {
        return start(record.id)
      }),
    )
  }

  async function cancel(id: string): Promise<void> {
    state.controllers.get(id)?.abort()

    await updateTool(id, cancelRecord)

    await dropWaitingTool(id)
  }

  function stop(): void {
    state.stopped = true

    for (const controller of state.controllers.values()) {
      controller.abort()
    }

    state.controllers.clear()
  }

  function configure(run: ToolRunner | null): void {
    state.runner = run
    state.stopped = false
  }

  function isOwned(id: string): boolean {
    return state.controllers.has(id)
  }

  function isStopped(): boolean {
    return state.stopped
  }

  return { configure, start, resume, cancel, stop, isOwned, isStopped }
}

const queue = createToolQueue({
  key: 'toolQueue',
  load: getTool,
  list: listTools,
})

/**
 * Wired in boot.ts, so tests can hand the queue a fake runner.
 */
export function configureToolQueue(run: ToolRunner): void {
  queue.configure(run)
}

export function startTool(id: string): Promise<void> {
  return queue.start(id)
}

export function resumeToolQueue(): Promise<void> {
  return queue.resume()
}

export function cancelTool(id: string): Promise<void> {
  return queue.cancel(id)
}

/**
 * Closes the queue and aborts running jobs.
 */
export function stopToolQueue(): void {
  queue.stop()
}

export function isToolOwned(id: string): boolean {
  return queue.isOwned(id)
}

export function isToolQueueStopped(): boolean {
  return queue.isStopped()
}
