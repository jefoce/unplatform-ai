'use client'

import { isNil } from 'lodash-es'
import { mutate } from 'swr'
import { create } from 'zustand'
import { subscribeWithSelector } from 'zustand/middleware'

import type { ToolCreateBody } from '@/core/api/tools'
import { CUSTOM_IMAGE_MAX_WAIT_MS, TOOL_RUN_POLL_MS } from '@/core/constants'
import { isNonEmptyString, isOneOf } from '@/core/guards'
import type { ToolRecord } from '@/core/schemas/tool-record'
import { TOOL_ACTIVE_STATUSES, type ToolRole } from '@/core/tools/tool-types'
import { useHistoryVersionStore } from '@/features/shared/history-version-store'
import { useHistoryViewerStore } from '@/features/shared/history-viewer-store'
import { getEditStack } from '@/lib/api/edits'
import { editStackKey } from '@/lib/api/swr-keys'
import { createTool, getTool } from '@/lib/api/tools'
import { refreshHistoryFeeds } from '@/lib/history-feed-refresh'
import { refreshImages } from '@/lib/image-feed-refresh'

interface ToolRunEntry {
  record: ToolRecord | null
  error: Error | null
  isDone: boolean
}

interface ToolRunState {
  version: number
  update: (id: string, entry: ToolRunEntry) => void
  pruneFinished: () => void
}

// Entries live outside the store so a poll only notifies, never copies the map.
const runEntries = new Map<string, ToolRunEntry>()

const useToolRunStore = create<ToolRunState>()(
  subscribeWithSelector((set) => {
    return {
      version: 0,
      update: (id, entry) => {
        runEntries.set(id, entry)

        set((state) => {
          return { version: state.version + 1 }
        })
      },
      pruneFinished: () => {
        let didPrune = false

        for (const [id, entry] of runEntries) {
          if (entry.isDone) {
            runEntries.delete(id)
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
  return !isOneOf(TOOL_ACTIVE_STATUSES, record.status)
}

function sourceRecordId(record: ToolRecord): string | null {
  const { source } = record
  const value = 'recordId' in source ? source.recordId : null

  if (!isNonEmptyString(value)) {
    return null
  }

  return value
}

// Built-in tools that keep a fixed version toolId instead of the run id.
const ROLE_VERSION_TOOL_IDS: Partial<Record<ToolRole, string>> = {
  restore: 'restore',
  blur_background: 'blur-background',
  smooth_motion: 'smooth-motion',
  clean_up: 'clean-up',
}

function versionToolIdOf(record: ToolRecord): string | null {
  return ROLE_VERSION_TOOL_IDS[record.role] ?? null
}

async function findRunVersion(record: ToolRecord, recordId: string): Promise<string | null> {
  const stack = await getEditStack(recordId)

  const byId = stack.versions.find((entry) => {
    return entry.toolId === record.id
  })

  if (!isNil(byId)) {
    return byId.id
  }

  const roleToolId = versionToolIdOf(record)

  if (isNil(roleToolId)) {
    return null
  }

  for (let index = stack.versions.length - 1; index >= 0; index -= 1) {
    const entry = stack.versions[index]

    if (!isNil(entry) && entry.toolId === roleToolId) {
      return entry.id
    }
  }

  return null
}

/**
 * Version written by a finished run, or null when the run wrote none.
 */
export async function findToolVersion(record: ToolRecord): Promise<string | null> {
  const recordId = sourceRecordId(record)

  if (isNil(recordId) || record.outcome === 'no-faces') {
    return null
  }

  return findRunVersion(record, recordId)
}

async function waitForRunVersion(record: ToolRecord, recordId: string): Promise<string> {
  const deadline = Date.now() + CUSTOM_IMAGE_MAX_WAIT_MS

  for (;;) {
    await mutate(editStackKey(recordId))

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

  useHistoryVersionStore.getState().openVersion({ recordId, versionId })
}

function entryOf(record: ToolRecord, isDone: boolean): ToolRunEntry {
  return { record, error: null, isDone }
}

async function pollRun(id: string): Promise<void> {
  const deadline = Date.now() + CUSTOM_IMAGE_MAX_WAIT_MS

  for (;;) {
    try {
      const record = await getTool(id)

      useToolRunStore.getState().update(id, entryOf(record, false))

      if (isFinished(record)) {
        await selectCompletedVersion(record)
        await Promise.all([refreshHistoryFeeds(), refreshImages()])
        useToolRunStore.getState().update(id, entryOf(record, true))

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

  useToolRunStore.getState().pruneFinished()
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
