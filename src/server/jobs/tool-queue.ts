import 'server-only'

import { isEmpty, isNil } from 'lodash-es'

import type { ToolCancelOutcome } from '@/core/api/tools'
import { isRecordSource, type ToolRecord } from '@/core/schemas/tool-record'
import {
  blocksToolDeletion,
  TOOL_APP_CLOSED_REASON,
  TOOL_CANCEL_UNCONFIRMED_MESSAGE,
  TOOL_SOURCE_DELETED_REASON,
} from '@/core/tools/tool-types'

import { HttpError } from '../errors'
import { getTool, listTools } from '../repos/tools'
import { isToolOwnedByRecord } from './tool-cancel'
import { createQueue } from './tool-queue-core'
import type { ToolQueue, ToolQueueOptions, ToolRunner } from './tool-queue-types'

export function createToolQueue(options: ToolQueueOptions): ToolQueue {
  return createQueue(options)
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

export function cancelTool(id: string, reason?: string): Promise<ToolCancelOutcome> {
  if (isNil(reason)) {
    return queue.cancel(id)
  }

  return queue.cancel(id, { reason })
}

/**
 * Closes the queue and aborts running jobs.
 */
export function stopToolQueue(): void {
  queue.stop()
}

/**
 * Stops new tool work, cancels active runs with the app-closed reason and
 * bounded-waits for provider acknowledgement and settlement. Leftovers stay
 * cancel_unconfirmed so the record is never dropped while a run may continue.
 */
export async function shutdownToolQueue(): Promise<void> {
  queue.stop()

  const records = await listTools()

  const targets = records.filter((record) => {
    return blocksToolDeletion(record.status) || queue.isOwned(record.id)
  })

  await Promise.all(
    targets.map((record) => {
      return queue.cancel(record.id, { reason: TOOL_APP_CLOSED_REASON })
    }),
  )
}

export function isToolOwned(id: string): boolean {
  return queue.isOwned(id)
}

export function isToolQueueStopped(): boolean {
  return queue.isStopped()
}

export interface CancelToolsForRecordsParams {
  recordIds: readonly string[]
  versionId?: string
}

function ownsRecordInSet(record: ToolRecord, recordIds: readonly string[]): boolean {
  return recordIds.some((recordId) => {
    return isToolOwnedByRecord(record, recordId)
  })
}

function selectToolDeletionTargets(
  records: readonly ToolRecord[],
  params: CancelToolsForRecordsParams,
): ToolRecord[] {
  const { recordIds, versionId } = params

  return records.filter((record) => {
    if (!blocksToolDeletion(record.status)) {
      return false
    }

    if (!isNil(versionId)) {
      return (
        isRecordSource(record.source) &&
        recordIds.includes(record.source.recordId) &&
        record.fromVersionId === versionId
      )
    }

    return ownsRecordInSet(record, recordIds)
  })
}

/**
 * Cancels every active or unconfirmed tool run owned by the deleting records and
 * waits for the provider acknowledgement and settlement. Refuses with 409 if any
 * cancel could not be confirmed within the bound.
 */
export async function cancelToolsForRecords(params: CancelToolsForRecordsParams): Promise<void> {
  const records = await listTools()
  const targets = selectToolDeletionTargets(records, params)

  if (isEmpty(targets)) {
    return
  }

  const outcomes = await Promise.all(
    targets.map((record) => {
      return cancelTool(record.id, TOOL_SOURCE_DELETED_REASON)
    }),
  )

  if (
    outcomes.some((outcome) => {
      return outcome === 'unconfirmed'
    })
  ) {
    throw new HttpError(409, TOOL_CANCEL_UNCONFIRMED_MESSAGE)
  }
}

/**
 * Late check inside a parent delete lock so a new blocking tool run cannot slip through.
 */
export async function assertNoBlockingToolsForRecords(
  params: CancelToolsForRecordsParams,
): Promise<void> {
  const records = await listTools()
  const targets = selectToolDeletionTargets(records, params)

  if (!isEmpty(targets)) {
    throw new HttpError(409, TOOL_CANCEL_UNCONFIRMED_MESSAGE)
  }
}

interface CancelToolsForSourceParams {
  recordId: string
  versionId?: string
}

/**
 * Cancels active runs whose source record or pinned version was deleted.
 */
export async function cancelToolsForSource(params: CancelToolsForSourceParams): Promise<void> {
  await cancelToolsForRecords({ recordIds: [params.recordId], versionId: params.versionId })
}
