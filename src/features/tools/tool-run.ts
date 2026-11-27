'use client'

import { isNil } from 'lodash-es'
import { mutate } from 'swr'
import { create } from 'zustand'
import { subscribeWithSelector } from 'zustand/middleware'

import type { ToolCreateBody } from '@/core/api/tools'
import { CUSTOM_IMAGE_MAX_WAIT_MS, TOOL_RUN_POLL_MS } from '@/core/constants'
import { isOneOf } from '@/core/guards'
import { isRecordSource, type ToolRecord } from '@/core/schemas/tool-record'
import { toolKindForRole, toolLabelForRole } from '@/core/tools/tool-catalog'
import type { ToolKind } from '@/core/tools/tool-kind'
import { TOOL_ACTIVE_STATUSES } from '@/core/tools/tool-types'
import { useHistoryVersionStore } from '@/features/shared/history-version-store'
import { useHistoryViewerStore } from '@/features/shared/history-viewer-store'
import { editStackKey } from '@/lib/api/swr-keys'
import { createTool, getTool } from '@/lib/api/tools'
import { refreshHistoryFeeds } from '@/lib/history-feed-refresh'
import { refreshImages } from '@/lib/image-feed-refresh'

import { findRunVersion, isStackNotFound, readRunStack, sourceRecordId } from './tool-run-version'

export interface ToolRunEntry {
  record: ToolRecord | null
  error: Error | null
  isDone: boolean
}

/**
 * Source metadata a run needs to appear in the panel footer and the Versions strip.
 */
export interface ToolRunMeta {
  recordId: string
  itemId: string
  kind: ToolKind
  label: string
  body: ToolCreateBody
}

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
        runEntries.set(id, entry)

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
          if (entry.isDone) {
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

function metaOf(body: ToolCreateBody): ToolRunMeta | null {
  const { source } = body

  if (!isRecordSource(source)) {
    return null
  }

  const kind = toolKindForRole(body.role)

  if (isNil(kind)) {
    return null
  }

  return {
    recordId: source.recordId,
    itemId: source.outputId ?? source.recordId,
    kind,
    label: toolLabelForRole(body.role),
    body,
  }
}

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
  return !isOneOf(TOOL_ACTIVE_STATUSES, record.status)
}

async function waitForRunVersion(record: ToolRecord, recordId: string): Promise<string | null> {
  const deadline = Date.now() + CUSTOM_IMAGE_MAX_WAIT_MS

  for (;;) {
    await mutate(editStackKey(recordId)).catch((error: unknown) => {
      if (!isStackNotFound(error)) {
        throw error
      }
    })

    const stack = await readRunStack(recordId)

    if (isNil(stack)) {
      return null
    }

    const versionId = await findRunVersion(record, recordId)

    if (!isNil(versionId)) {
      return versionId
    }

    if (Date.now() >= deadline) {
      throw new Error('The new edit version did not appear')
    }

    await sleep(TOOL_RUN_POLL_MS)
  }
}

async function selectCompletedVersion(record: ToolRecord): Promise<void> {
  const recordId = sourceRecordId(record)
  const selectedId = useHistoryViewerStore.getState().selectedId

  if (isNil(recordId) || selectedId !== recordId || record.outcome === 'no-faces') {
    return
  }

  const versionId = await waitForRunVersion(record, recordId)

  if (isNil(versionId)) {
    return
  }

  useHistoryVersionStore.getState().openVersion({ recordId, versionId })
}

function entryOf(record: ToolRecord, isDone: boolean): ToolRunEntry {
  return { record, error: null, isDone }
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

async function finishRun(id: string, record: ToolRecord): Promise<void> {
  if (record.status === 'completed') {
    await selectCompletedVersion(record)
  }

  await refreshRunStack(record)
  await Promise.all([refreshHistoryFeeds(), refreshImages()])
  useToolRunStore.getState().update(id, entryOf(record, true))
}

async function pollRun(id: string): Promise<void> {
  const deadline = Date.now() + CUSTOM_IMAGE_MAX_WAIT_MS

  for (;;) {
    try {
      const record = await getTool(id)

      useToolRunStore.getState().update(id, entryOf(record, false))

      if (isFinished(record)) {
        await finishRun(id, record)

        return
      }
    } catch (error) {
      useToolRunStore.getState().update(id, { record: null, error: errorOf(error), isDone: true })

      return
    }

    if (Date.now() >= deadline) {
      useToolRunStore.getState().update(id, {
        record: null,
        error: new Error('Tool run did not finish in time'),
        isDone: true,
      })

      return
    }

    await sleep(TOOL_RUN_POLL_MS)
  }
}

/**
 * Posts one tool run, refreshes both feeds and starts its poll.
 */
export async function startToolRun(body: ToolCreateBody): Promise<ToolRecord> {
  const record = await createTool(body)
  const meta = metaOf(body)

  useToolRunStore.getState().pruneFinished()

  if (!isNil(meta)) {
    runMeta.set(record.id, meta)
  }

  useToolRunStore.getState().update(record.id, entryOf(record, false))

  void pollRun(record.id)

  await Promise.all([refreshHistoryFeeds(), refreshImages()])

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
