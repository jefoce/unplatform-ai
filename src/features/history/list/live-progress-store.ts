'use client'

import { isEqual, isNil } from 'lodash-es'
import { create } from 'zustand'

import type { GenerationRecord } from '@/core/schemas/generation-record'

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

/**
 * Pushes the latest poll percents into the live store.
 */
export function syncLiveProgress(records: GenerationRecord[]): void {
  useLiveProgressStore.getState().apply(records)
}
