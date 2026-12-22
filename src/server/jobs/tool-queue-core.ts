import 'server-only'

import { isNil } from 'lodash-es'

import type { ToolCancelOutcome } from '@/core/api/tools'
import { TOOL_CANCEL_WAIT_MS } from '@/core/constants'
import { messageOf } from '@/core/errors'
import { isOneOf } from '@/core/guards'
import type { ToolRecord } from '@/core/schemas/tool-record'
import {
  blocksToolDeletion,
  TOOL_ACTIVE_STATUSES,
  TOOL_APP_CLOSED_REASON,
  TOOL_USER_REASON,
} from '@/core/tools/tool-types'

import { globalState } from '../global-state'
import { updateTool } from '../repos/tools'
import { runWithEngineRecord } from '../tools/onnx/engine-context'
import { dropWaitingTool } from '../tools/tool-waiting'
import { requestProviderCancel } from './tool-cancel'
import type {
  CancelToolOptions,
  ToolOutcome,
  ToolQueue,
  ToolQueueOptions,
  ToolRunner,
} from './tool-queue-types'
import { markToolCancelled, markToolCancelUnconfirmed } from './tool-status-store'
import { waitWithin } from './wait-within'

interface ToolRunHandle {
  controller: AbortController
  settled: Promise<void>
  resolveSettled: () => void
}

interface ToolQueueState {
  runner: ToolRunner | null
  runs: Map<string, ToolRunHandle>
  stopped: boolean
}

interface ToolQueueContext {
  state: ToolQueueState
  options: ToolQueueOptions
}

function createState(): ToolQueueState {
  return { runner: null, runs: new Map(), stopped: false }
}

function createRunHandle(): ToolRunHandle {
  const { promise: settled, resolve: resolveSettled } = Promise.withResolvers<void>()

  return { controller: new AbortController(), settled, resolveSettled }
}

async function failTool(id: string, error: unknown): Promise<void> {
  await updateTool(id, (record) => {
    if (!isOneOf(TOOL_ACTIVE_STATUSES, record.status)) {
      return null
    }

    return { ...record, status: 'failed', error: messageOf(error, 'Tool failed') }
  })
}

interface DropRunParams {
  state: ToolQueueState
  id: string
  handle: ToolRunHandle
}

function dropRun(params: DropRunParams): void {
  const { state, id, handle } = params

  if (state.runs.get(id) === handle) {
    state.runs.delete(id)
    handle.resolveSettled()
  }
}

interface EnrollParams {
  state: ToolQueueState
  id: string
}

/**
 * Claims the id before any await, so a later start sees it owned and stops.
 */
function enroll(params: EnrollParams): ToolRunHandle | null {
  const { state, id } = params

  if (state.stopped || isNil(state.runner) || state.runs.has(id)) {
    return null
  }

  const handle = createRunHandle()

  state.runs.set(id, handle)

  return handle
}

interface ActivateToolParams {
  context: ToolQueueContext
  id: string
  handle: ToolRunHandle
}

async function activateTool(params: ActivateToolParams): Promise<void> {
  const { context, id, handle } = params
  const { state } = context
  let outcome: ToolOutcome = 'done'

  try {
    const runJob = () => {
      return state.runner?.(id, handle.controller.signal)
    }

    outcome = (await runWithEngineRecord(id, runJob)) ?? 'done'
  } catch (error) {
    await failTool(id, error)
  } finally {
    dropRun({ state, id, handle })
  }

  if (outcome === 'requeue') {
    await startToolRun({ context, id })
  }
}

interface StartToolRunParams {
  context: ToolQueueContext
  id: string
}

async function startToolRun(params: StartToolRunParams): Promise<void> {
  const { context, id } = params
  const { state, options } = context
  const handle = enroll({ state, id })

  if (isNil(handle)) {
    return
  }

  let record: ToolRecord | null = null

  try {
    record = await options.load(id)
  } catch (error) {
    dropRun({ state, id, handle })

    throw error
  }

  if (isNil(record) || !isOneOf(TOOL_ACTIVE_STATUSES, record.status)) {
    dropRun({ state, id, handle })

    return
  }

  await activateTool({ context, id, handle })
}

async function resumeQueue(context: ToolQueueContext): Promise<void> {
  const records = await context.options.list()

  await Promise.all(
    records.map((record) => {
      return startToolRun({ context, id: record.id })
    }),
  )
}

interface UpdateCancelledReasonParams {
  id: string
  reason: string
}

async function updateCancelledReason(params: UpdateCancelledReasonParams): Promise<void> {
  const { id, reason } = params

  await updateTool(id, (record) => {
    if (record.status !== 'cancelled') {
      return null
    }

    return { ...record, reason }
  })
}

interface WaitForCancelParams {
  record: ToolRecord
  handle: ToolRunHandle | undefined
  reason: string
  timeoutMs: number
}

/**
 * Aborts and bounded-waits for both the provider cancel acknowledgement and run settlement.
 */
async function waitForCancel(params: WaitForCancelParams): Promise<boolean> {
  const { record, handle, reason, timeoutMs } = params
  const deadline = Date.now() + timeoutMs

  const ackPromise = requestProviderCancel({
    record,
    timeoutMs,
    isRetry: record.status === 'cancel_unconfirmed',
  })

  handle?.controller.abort(reason)

  const ack = await waitWithin(ackPromise, deadline)

  if (!ack.isDone || ack.value !== true) {
    return false
  }

  if (isNil(handle)) {
    return true
  }

  const settled = await waitWithin(handle.settled, deadline)

  return settled.isDone
}

interface CancelToolRunParams {
  context: ToolQueueContext
  id: string
  cancelOptions: CancelToolOptions
}

/**
 * Aborts, asks the provider to cancel and bounded-waits for ack and settlement.
 * After a missed bound the record is cancel_unconfirmed and the handle stays in
 * runs only so a later delete or cancel can await settlement. It never restarts.
 */
async function cancelToolRun(params: CancelToolRunParams): Promise<ToolCancelOutcome> {
  const { context, id, cancelOptions } = params
  const reason = cancelOptions.reason ?? TOOL_USER_REASON
  const timeoutMs = cancelOptions.timeoutMs ?? TOOL_CANCEL_WAIT_MS
  const initial = await context.options.load(id)
  const deadline = Date.now() + timeoutMs

  if (isNil(initial)) {
    return 'not_found'
  }

  if (initial.status === 'cancelled') {
    await updateCancelledReason({ id, reason })
    await dropWaitingTool(id)

    return 'cancelled'
  }

  if (!blocksToolDeletion(initial.status)) {
    const handle = context.state.runs.get(id)

    if (!isNil(handle)) {
      await waitWithin(handle.settled, deadline)
    }

    await dropWaitingTool(id)

    return 'not_active'
  }

  const handle = context.state.runs.get(id)
  const isConfirmed = await waitForCancel({ record: initial, handle, reason, timeoutMs })

  if (!isConfirmed) {
    await markToolCancelUnconfirmed({ id, reason })
    await dropWaitingTool(id)

    return 'unconfirmed'
  }

  await markToolCancelled({ id, reason })
  await dropWaitingTool(id)

  return 'cancelled'
}

export function createQueue(options: ToolQueueOptions): ToolQueue {
  const state = globalState<ToolQueueState>(`toolQueue:${options.key}`, createState)
  const context: ToolQueueContext = { state, options }

  function configure(run: ToolRunner | null): void {
    state.runner = run
    state.stopped = false
  }

  function start(id: string): Promise<void> {
    return startToolRun({ context, id })
  }

  function resume(): Promise<void> {
    return resumeQueue(context)
  }

  function cancel(id: string, cancelOptions: CancelToolOptions = {}): Promise<ToolCancelOutcome> {
    return cancelToolRun({ context, id, cancelOptions })
  }

  function stop(): void {
    state.stopped = true

    for (const handle of state.runs.values()) {
      handle.controller.abort(TOOL_APP_CLOSED_REASON)
    }
  }

  function isOwned(id: string): boolean {
    return state.runs.has(id)
  }

  function isStopped(): boolean {
    return state.stopped
  }

  return { configure, start, resume, cancel, stop, isOwned, isStopped }
}
