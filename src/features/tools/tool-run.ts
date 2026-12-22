'use client'

import { isEqual, isNil } from 'lodash-es'
import { toast } from 'sonner'
import { mutate } from 'swr'
import { create } from 'zustand'
import { subscribeWithSelector } from 'zustand/middleware'

import type { ToolCreateBody } from '@/core/api/tools'
import { TOOL_RUN_POLL_MS } from '@/core/constants'
import { isRecordSource, type ToolRecord } from '@/core/schemas/tool-record'
import { RESTORE_NO_FACES_MESSAGE } from '@/core/tools/restore-gate'
import { isRunActive, toolMaxWaitMs, type ToolRole } from '@/core/tools/tool-types'
import { useHistoryVersionStore } from '@/features/shared/history-version-store'
import { useHistoryViewerStore } from '@/features/shared/history-viewer-store'
import { editStackKey } from '@/lib/api/swr-keys'
import { createTool, getTool } from '@/lib/api/tools'
import { refreshHistoryFeeds } from '@/lib/history-feed-refresh'
import { refreshImages } from '@/lib/image-feed-refresh'

import { syncToolRunActivity } from './tool-run-activity'
import { activeRunRecordOf } from './tool-run-guard'
import { metaOf } from './tool-run-meta'
import type { ToolRunEntry, ToolRunMeta, ToolRunSourcePreview } from './tool-run-types'
import { isStackNotFound, sourceRecordId, waitForRunVersion } from './tool-run-version'
import { startToolOnce } from './tool-start-once'

interface ToolRunState {
  version: number
  update: (id: string, entry: ToolRunEntry) => void
  bump: () => void
  pruneFinished: () => void
}

// Entries live outside the store so a poll only notifies, never copies the map.
export const runEntries = new Map<string, ToolRunEntry>()
export const runMeta = new Map<string, ToolRunMeta>()

export const useToolRunStore = create<ToolRunState>()(
  subscribeWithSelector((set) => {
    return {
      version: 0,
      update: (id, entry) => {
        const previous = runEntries.get(id)

        runEntries.set(id, entry)

        if (isEqual(previous, entry)) {
          return
        }

        set((state) => {
          return { version: state.version + 1 }
        })
      },
      bump: () => {
        set((state) => {
          return { version: state.version + 1 }
        })
      },
      pruneFinished: () => {
        let didPrune = false

        for (const [id, entry] of runEntries) {
          if (entry.isDone && entry.record?.outcome !== 'no-faces') {
            runEntries.delete(id)
            runMeta.delete(id)
            didPrune = true
          }
        }

        if (didPrune) {
          set((state) => {
            return { version: state.version + 1 }
          })
        }
      },
    }
  }),
)

const NOOP = () => {}

export type ToolProgressHandler = (progress: number | null) => void

export interface ToolRunTracker {
  onComplete: (handler?: () => void) => Promise<ToolRecord>
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

function errorOf(error: unknown): Error {
  if (error instanceof Error) {
    return error
  }

  return new Error('Tool run failed')
}

function isFinished(record: ToolRecord): boolean {
  return !isRunActive(record.status)
}

async function selectCompletedVersion(record: ToolRecord): Promise<void> {
  const recordId = sourceRecordId(record)
  const selectedId = useHistoryViewerStore.getState().selectedId

  if (isNil(recordId) || selectedId !== recordId || record.outcome === 'no-faces') {
    return
  }

  const versionId = await waitForRunVersion({ record, recordId })

  if (isNil(versionId)) {
    return
  }

  useHistoryVersionStore.getState().openVersion({ recordId, versionId })
}

function entryOf(record: ToolRecord, isDone: boolean): ToolRunEntry {
  return { record, error: null, isDone }
}

function syncRunActivity(id: string): void {
  const meta = runMeta.get(id)
  const entry = runEntries.get(id)

  if (isNil(meta) || isNil(entry)) {
    return
  }

  syncToolRunActivity({ toolKind: meta.kind, recordId: meta.recordId, entry })
}

async function refreshRunStack(record: ToolRecord): Promise<void> {
  const recordId = sourceRecordId(record)

  if (isNil(recordId)) {
    return
  }

  await mutate(editStackKey(recordId)).catch((error: unknown) => {
    if (!isStackNotFound(error)) {
      throw error
    }
  })
}

function isRunTracked(id: string): boolean {
  return runEntries.has(id)
}

async function finishRun(id: string, record: ToolRecord): Promise<void> {
  if (!isRunTracked(id)) {
    return
  }

  if (record.status === 'completed' && record.outcome === 'no-faces') {
    toast.info(RESTORE_NO_FACES_MESSAGE)
  }

  if (record.status === 'completed') {
    await selectCompletedVersion(record)
  }

  if (!isRunTracked(id)) {
    return
  }

  await refreshRunStack(record)

  if (!isRunTracked(id)) {
    return
  }

  useToolRunStore.getState().update(id, entryOf(record, true))
  syncRunActivity(id)

  // Feeds and thumbnails refresh after the completion frame, so they never block it.
  void Promise.all([refreshHistoryFeeds(), refreshImages()])
}

async function pollRun(id: string, role: ToolRole): Promise<void> {
  const deadline = Date.now() + toolMaxWaitMs(role)

  for (;;) {
    if (!isRunTracked(id)) {
      return
    }

    try {
      const record = await getTool(id)

      if (!isRunTracked(id)) {
        return
      }

      useToolRunStore.getState().update(id, entryOf(record, false))
      syncRunActivity(id)

      if (isFinished(record)) {
        await finishRun(id, record)

        return
      }
    } catch (error) {
      if (!isRunTracked(id)) {
        return
      }

      useToolRunStore.getState().update(id, { record: null, error: errorOf(error), isDone: true })
      syncRunActivity(id)

      return
    }

    if (!isRunTracked(id)) {
      return
    }

    if (Date.now() >= deadline) {
      useToolRunStore.getState().update(id, {
        record: null,
        error: new Error('Tool run did not finish in time'),
        isDone: true,
      })

      syncRunActivity(id)

      return
    }

    await sleep(TOOL_RUN_POLL_MS)
  }
}

/**
 * Posts one tool run, refreshes both feeds and starts its poll.
 * A repeated start reuses the active run or the in-flight post.
 */
export function startToolRun(
  body: ToolCreateBody,
  sourcePreview?: ToolRunSourcePreview,
): Promise<ToolRecord> {
  return startToolOnce(body, (pendingBody) => {
    return postToolRun(pendingBody, sourcePreview)
  })
}

async function postToolRun(
  body: ToolCreateBody,
  sourcePreview?: ToolRunSourcePreview,
): Promise<ToolRecord> {
  const meta = metaOf(body, sourcePreview)

  // Only a record run reuses an active one. Upload runs may stack.
  let activeRecord: ToolRecord | null = null

  if (isRecordSource(body.source)) {
    activeRecord = activeRunRecordOf({ entries: runEntries, metas: runMeta, meta })
  }

  if (!isNil(activeRecord)) {
    return activeRecord
  }

  const record = await createTool(body)

  useToolRunStore.getState().pruneFinished()

  if (!isNil(meta)) {
    runMeta.set(record.id, meta)
  }

  useToolRunStore.getState().update(record.id, entryOf(record, false))
  syncRunActivity(record.id)

  // A run started from the open viewer takes the selection, so its media is
  // the run from the first frame instead of whatever version was open.
  if (!isNil(meta) && useHistoryViewerStore.getState().selectedId === meta.itemId) {
    useHistoryVersionStore.getState().openVersion({ recordId: meta.recordId, versionId: record.id })
  }

  void pollRun(record.id, body.role)

  void Promise.all([refreshHistoryFeeds(), refreshImages()])

  return record
}

/**
 * Resolves with the finished record once, after its version is selected.
 */
export function trackToolRun(id: string, onProgress?: ToolProgressHandler): ToolRunTracker {
  return {
    onComplete: (handler) => {
      return new Promise<ToolRecord>((resolve, reject) => {
        let isSettled = false
        let unsubscribe = NOOP

        const settle = (entry: ToolRunEntry): void => {
          if (isSettled) {
            return
          }

          if (!isNil(entry.error)) {
            isSettled = true
            unsubscribe()
            reject(entry.error)

            return
          }

          const { record } = entry

          if (isNil(record)) {
            return
          }

          onProgress?.(record.progress ?? null)

          if (!entry.isDone) {
            return
          }

          isSettled = true
          unsubscribe()
          handler?.()
          resolve(record)
        }

        unsubscribe = useToolRunStore.subscribe(
          (state) => {
            return state.version
          },
          () => {
            const entry = runEntries.get(id)

            if (!isNil(entry)) {
              settle(entry)
            }
          },
          { fireImmediately: true },
        )

        // fireImmediately can settle during subscribe, before the handle exists.
        if (isSettled) {
          unsubscribe()
        }
      })
    },
  }
}
