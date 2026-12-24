import 'server-only'

import { isNil } from 'lodash-es'

import type { ToolRecord } from '@/core/schemas/tool-record'

import { requestProviderCancel } from './tool-cancel'
import { waitWithin } from './wait-within'

type LoadTool = (id: string) => Promise<ToolRecord | null>

export interface ToolRunHandle {
  controller: AbortController
  settled: Promise<void>
  resolveSettled: () => void
}

interface WaitForCancelParams {
  load: LoadTool
  record: ToolRecord
  handle: ToolRunHandle | undefined
  reason: string
  timeoutMs: number
}

interface WaitForUnsentParams {
  load: LoadTool
  id: string
  handle: ToolRunHandle | undefined
  deadline: number
}

/**
 * A run without a job id is preparing, waiting for a slot or awaiting the submit reply.
 * Only the run knows which, so its settled status is the answer.
 */
async function waitForUnsentRun(params: WaitForUnsentParams): Promise<boolean> {
  const { load, id, handle, deadline } = params

  if (isNil(handle)) {
    return false
  }

  const settled = await waitWithin(handle.settled, deadline)

  if (!settled.isDone) {
    return false
  }

  const record = await load(id)

  return record?.status === 'cancelled'
}

/**
 * Aborts and bounded-waits for both the provider cancel acknowledgement and run settlement.
 */
export async function waitForCancel(params: WaitForCancelParams): Promise<boolean> {
  const { load, record, handle, reason, timeoutMs } = params
  const deadline = Date.now() + timeoutMs

  const ackPromise = requestProviderCancel({
    record,
    timeoutMs,
    isRetry: record.status === 'cancel_unconfirmed',
  })

  handle?.controller.abort(reason)

  const ack = await waitWithin(ackPromise, deadline)

  if (isNil(record.sessionId) && ack.isDone && !ack.value) {
    return waitForUnsentRun({ load, id: record.id, handle, deadline })
  }

  if (!ack.isDone || !ack.value) {
    return false
  }

  if (isNil(handle)) {
    return true
  }

  const settled = await waitWithin(handle.settled, deadline)

  return settled.isDone
}
