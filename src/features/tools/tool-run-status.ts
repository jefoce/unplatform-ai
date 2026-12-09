'use client'

import { isNil } from 'lodash-es'

import { isOneOf } from '@/core/guards'
import type { ToolRecord } from '@/core/schemas/tool-record'
import type { ToolKind } from '@/core/tools/tool-kind'
import {
  isRunActive,
  TOOL_APP_CLOSED_REASON,
  TOOL_CANCELLABLE_STATUSES,
  TOOL_SOURCE_DELETED_MESSAGE,
  TOOL_SOURCE_DELETED_REASON,
  TOOL_STOPPED_MESSAGE,
  toolErrorText,
  type ToolStatus,
} from '@/core/tools/tool-types'
import { type ViewedVersion, viewedVersionIdOf } from '@/features/shared/history-version-store'
import { cancelTool, removeTool } from '@/lib/api/tools'
import { toastError } from '@/lib/notify'

import { clearToolActivity } from './tool-activity-store'
import { runEntries, runMeta, startToolRun, useToolRunStore } from './tool-run'
import type { ToolRunEntry, ToolRunMeta, ToolRunView } from './tool-run-types'

interface ViewParams {
  id: string
  meta: ToolRunMeta
  entry: ToolRunEntry
}

function statusOf(entry: ToolRunEntry): ToolStatus {
  if (!isNil(entry.record)) {
    return entry.record.status
  }

  if (isNil(entry.error)) {
    return 'queued'
  }

  return 'failed'
}

function errorOfView(entry: ToolRunEntry, status: ToolStatus): Error | null {
  if (!isNil(entry.error)) {
    return entry.error
  }

  if (status === 'cancelled' && entry.record?.reason === TOOL_APP_CLOSED_REASON) {
    return new Error(TOOL_STOPPED_MESSAGE)
  }

  if (status === 'cancelled' && entry.record?.reason === TOOL_SOURCE_DELETED_REASON) {
    return new Error(TOOL_SOURCE_DELETED_MESSAGE)
  }

  if (status !== 'failed') {
    return null
  }

  return new Error(toolErrorText(entry.record?.error))
}

interface RecordRuntime {
  progress: number | null
  etaSeconds: number | null
  waitingFor: string | null
}

function runtimeOf(record: ToolRecord | null): RecordRuntime {
  return {
    progress: record?.progress ?? null,
    etaSeconds: record?.etaSeconds ?? null,
    waitingFor: record?.waitingFor ?? null,
  }
}

function viewOf(params: ViewParams): ToolRunView {
  const { id, meta, entry } = params
  const status = statusOf(entry)
  const record = entry.record
  const { progress, etaSeconds, waitingFor } = runtimeOf(record)
  const error = errorOfView(entry, status)
  const outcome = record?.outcome ?? null
  const isInterrupted = status === 'cancelled' && record?.reason === TOOL_APP_CLOSED_REASON

  return {
    id,
    recordId: meta.recordId,
    itemId: meta.itemId,
    kind: meta.kind,
    label: meta.label,
    status,
    progress,
    etaSeconds,
    waitingFor,
    error,
    outcome,
    role: meta.body.role,
    engine: meta.body.engine,
    source: meta.body.source,
    inputs: meta.body.inputs,
    binding: meta.body.binding ?? null,
    isDone: entry.isDone,
    isFailed: !isNil(error),
    isCancelled: status === 'cancelled',
    isWaiting: status === 'waiting',
    isInterrupted,
    canCancel: isOneOf(TOOL_CANCELLABLE_STATUSES, status),
  }
}

/**
 * Every run still tracked for one record, oldest first.
 */
export function toolRunViewsFor(recordId: string): ToolRunView[] {
  const views: ToolRunView[] = []

  for (const [id, meta] of runMeta) {
    const entry = runEntries.get(id)

    if (isNil(entry) || meta.recordId !== recordId) {
      continue
    }

    views.push(viewOf({ id, meta, entry }))
  }

  return views
}

/**
 * Latest run for one output item, any status. Used by the panel footer.
 */
export function latestToolRunFor(recordId: string, itemId: string): ToolRunView | null {
  let latest: ToolRunView | null = null

  for (const [id, meta] of runMeta) {
    const entry = runEntries.get(id)

    if (isNil(entry) || meta.recordId !== recordId || meta.itemId !== itemId) {
      continue
    }

    latest = viewOf({ id, meta, entry })
  }

  return latest
}

interface LatestToolRunOfKindParams {
  recordId: string
  toolKind: ToolKind
}

/**
 * Latest run for one record and tool.
 * The panel footer and prompt bar read their activity from this run.
 */
export function latestToolRunOfKind(params: LatestToolRunOfKindParams): ToolRunView | null {
  const { recordId, toolKind } = params
  let latest: ToolRunView | null = null

  for (const [id, meta] of runMeta) {
    const entry = runEntries.get(id)

    if (isNil(entry) || meta.recordId !== recordId || meta.kind !== toolKind) {
      continue
    }

    latest = viewOf({ id, meta, entry })
  }

  return latest
}

/**
 * Every tracked run across records, oldest start first.
 */
export function allToolRunViews(): ToolRunView[] {
  const views: ToolRunView[] = []

  for (const [id, meta] of runMeta) {
    const entry = runEntries.get(id)

    if (isNil(entry)) {
      continue
    }

    views.push(viewOf({ id, meta, entry }))
  }

  return views
}

/**
 * One tracked run by id, undefined once it leaves the store.
 */
export function toolRunById(id: string): ToolRunView | undefined {
  const meta = runMeta.get(id)
  const entry = runEntries.get(id)

  if (isNil(meta) || isNil(entry)) {
    return undefined
  }

  return viewOf({ id, meta, entry })
}

/**
 * Runs that still belong in the Versions strip: active, waiting, interrupted
 * or failed ones. A failed or no-faces run stays until the user dismisses it.
 */
export function activeToolRunsFor(recordId: string): ToolRunView[] {
  return toolRunViewsFor(recordId).filter((view) => {
    if (view.isWaiting || view.isInterrupted || view.isFailed || view.outcome === 'no-faces') {
      return true
    }

    return isRunActive(view.status)
  })
}

/**
 * Live ids of the runs still in progress for one tool kind on the given records.
 */
export function activeToolRunIdsOfKind(kind: ToolKind, recordIds: readonly string[]): string[] {
  return allToolRunViews()
    .filter((view) => {
      return view.kind === kind && isRunActive(view.status) && recordIds.includes(view.recordId)
    })
    .map((view) => {
      return view.id
    })
}

/**
 * First run still in progress for a record, or undefined once it finishes.
 */
export function activeToolRunFor(recordId: string): ToolRunView | undefined {
  return activeToolRunsFor(recordId).find((run) => {
    return isRunActive(run.status)
  })
}

/**
 * True while any tool run is still active.
 * The glass probe waits for an idle app before it samples frames.
 */
export function hasActiveToolRun(): boolean {
  for (const entry of runEntries.values()) {
    if (!entry.isDone && isRunActive(statusOf(entry))) {
      return true
    }
  }

  return false
}

/**
 * Re-renders the caller whenever any run entry changes.
 */
export function useToolRunTick(): void {
  useToolRunStore((state) => {
    return state.version
  })
}

export interface ToolRunKindState {
  isRunning: boolean
  progress: number | null
  activeIds: string[]
}

/**
 * Live run state for one tool kind, read from the shared run store.
 */
export function useToolRunKindState(kind: ToolKind): ToolRunKindState {
  useToolRunTick()

  const activeIds: string[] = []
  let progress: number | null = null

  for (const [id, meta] of runMeta) {
    if (meta.kind !== kind) {
      continue
    }

    const entry = runEntries.get(id)

    if (isNil(entry) || entry.isDone || !isRunActive(statusOf(entry))) {
      continue
    }

    activeIds.push(id)
    progress = entry.record?.progress ?? progress
  }

  return { isRunning: activeIds.length > 0, progress, activeIds }
}

/**
 * Active run whose row is selected in the Versions strip.
 * A failed, cancelled or other version returns undefined so no active overlay paints.
 */
export function selectedToolRunFor(
  recordId: string,
  viewed: ViewedVersion | null,
): ToolRunView | undefined {
  const viewedId = viewedVersionIdOf(recordId, viewed)

  if (isNil(viewedId)) {
    return undefined
  }

  return activeToolRunsFor(recordId).find((run) => {
    return run.id === viewedId && isRunActive(run.status)
  })
}

/**
 * Cancels one recorded run. Waiting runs are cancellable too.
 */
export function cancelToolRun(id: string): void {
  const meta = runMeta.get(id)

  void cancelTool(id)

  if (!isNil(meta)) {
    clearToolActivity({ toolKind: meta.kind, recordId: meta.recordId })
  }

  dismissToolRun(id)
}

/**
 * Forgets a finished run so the panel and the strip stop showing it.
 */
export function dismissToolRun(id: string): void {
  const entry = runEntries.get(id)

  if (isNil(entry) && !runMeta.has(id)) {
    return
  }

  if (!isNil(entry) && entry.isDone) {
    void removeTool(id)
  }

  runEntries.delete(id)
  runMeta.delete(id)
  useToolRunStore.getState().bump()
}

/**
 * Starts the same request again and replaces the failed card with the new run.
 */
export function retryToolRun(id: string): void {
  const meta = runMeta.get(id)

  if (isNil(meta)) {
    return
  }

  void startToolRun(meta.body)
    .then(() => {
      dismissToolRun(id)
    })
    .catch(toastError)
}
