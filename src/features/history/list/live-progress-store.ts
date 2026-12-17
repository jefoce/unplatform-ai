'use client'

import { isEqual, isNil } from 'lodash-es'
import { create } from 'zustand'

import { LIVE_PROGRESS_INTERVAL_MS } from '@/core/constants'
import type { GenerationRecord } from '@/core/schemas/generation-record'

type TimeoutId = ReturnType<typeof setTimeout>

interface LiveProgressState {
  byId: Record<string, number>
  apply: (records: GenerationRecord[]) => void
}

function percentOf(record: GenerationRecord): number | undefined {
  const percent = record.progress?.percent ?? record.submit?.progress

  if (isNil(percent)) {
    return undefined
  }

  return percent
}

/**
 * Latest percent per record, so a ring can advance without churning the list.
 */
export const useLiveProgressStore = create<LiveProgressState>((set) => {
  return {
    byId: {},
    apply: (records) => {
      const byId: Record<string, number> = {}

      for (const record of records) {
        const percent = percentOf(record)

        if (!isNil(percent)) {
          byId[record.id] = percent
        }
      }

      set((state) => {
        if (isEqual(state.byId, byId)) {
          return state
        }

        return { byId }
      })
    },
  }
})

let pendingRecords: GenerationRecord[] | null = null
let lastAppliedAt = -Infinity
let flushTimer: TimeoutId | null = null

function flushLiveProgress(): void {
  flushTimer = null

  if (isNil(pendingRecords)) {
    return
  }

  const records = pendingRecords

  pendingRecords = null
  lastAppliedAt = Date.now()
  useLiveProgressStore.getState().apply(records)
}

/**
 * Pushes the latest poll percents into the live store at most four times a second.
 * The leading update stays immediate so a new percent lands without a visible delay.
 */
export function syncLiveProgress(records: GenerationRecord[]): void {
  const now = Date.now()
  const elapsed = now - lastAppliedAt

  if (elapsed >= LIVE_PROGRESS_INTERVAL_MS && isNil(flushTimer)) {
    lastAppliedAt = now
    useLiveProgressStore.getState().apply(records)

    return
  }

  pendingRecords = records

  const delay = Math.max(0, LIVE_PROGRESS_INTERVAL_MS - elapsed)

  flushTimer ??= setTimeout(flushLiveProgress, delay)
}
