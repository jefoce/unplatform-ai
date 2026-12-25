'use client'

import { isEmpty, isEqual, isNil } from 'lodash-es'
import { useStoreWithEqualityFn } from 'zustand/traditional'

import type { ToolCancelOutcome } from '@/core/api/tools'
import type { ToolKind } from '@/core/tools/tool-kind'
import { isRunActive } from '@/core/tools/tool-types'
import { type ViewedVersion, viewedVersionIdOf } from '@/features/shared/history-version-store'
import { cancelTool, removeTool } from '@/lib/api/tools'
import { toastError } from '@/lib/notify'

import { clearToolActivity } from './tool-activity-store'
import { runEntries, runMeta, useToolRunStore } from './tool-run'
import type { ToolRunView } from './tool-run-types'
import { statusOf, viewOf } from './tool-run-view'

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

export interface ToolRunKindState {
  isRunning: boolean
  progress: number | null
  activeIds: string[]
}

function toolRunKindStateOf(kind: ToolKind): ToolRunKindState {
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

  return { isRunning: !isEmpty(activeIds), progress, activeIds }
}

/**
 * Live run state for one tool kind, read from the shared run store.
 * Unrelated run changes keep the previous snapshot and skip the render.
 */
export function useToolRunKindState(kind: ToolKind): ToolRunKindState {
  return useStoreWithEqualityFn(
    useToolRunStore,
    () => {
      return toolRunKindStateOf(kind)
    },
    isEqual,
  )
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

function markCancelUnconfirmed(id: string): void {
  const entry = runEntries.get(id)

  if (isNil(entry) || isNil(entry.record)) {
    return
  }

  useToolRunStore.getState().update(id, {
    record: { ...entry.record, status: 'cancel_unconfirmed' },
    error: null,
    isDone: true,
  })
}

/**
 * Cancels one recorded run. Waiting runs are cancellable too.
 */
export async function cancelToolRun(id: string): Promise<void> {
  const meta = runMeta.get(id)
  let outcome: ToolCancelOutcome

  try {
    outcome = await cancelTool(id)
  } catch (error) {
    toastError(error, 'Could not cancel the run')

    return
  }

  if (!isNil(meta)) {
    clearToolActivity({ toolKind: meta.kind, recordId: meta.recordId })
  }

  if (outcome === 'unconfirmed') {
    markCancelUnconfirmed(id)

    return
  }

  dismissToolRun(id)
}

/** Tells everybody who waits for a run that it ends here. Without it they would wait for good. */
function settleAsCancelled(id: string): void {
  const entry = runEntries.get(id)

  if (isNil(entry) || isNil(entry.record) || entry.isDone) {
    return
  }

  useToolRunStore.getState().update(id, {
    record: { ...entry.record, status: 'cancelled' },
    error: null,
    isDone: true,
  })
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
    void removeTool(id).catch(toastError)
  }

  settleAsCancelled(id)

  runEntries.delete(id)
  runMeta.delete(id)
  useToolRunStore.getState().bump()
}
