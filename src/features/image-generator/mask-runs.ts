'use client'

import { isNil } from 'lodash-es'
import { create } from 'zustand'
import { useShallow } from 'zustand/react/shallow'

import type { AttachedTo, ImageRecord } from '@/core/schemas/image-record'

export interface MaskRun {
  id: string
  attachedTo: AttachedTo
}

interface MaskRunsStore {
  runs: MaskRun[]
  add: (run: MaskRun) => void
  remove: (id: string) => void
}

/**
 * Mask runs started in this session, watched for their ready toast.
 */
export const useMaskRunStore = create<MaskRunsStore>((set) => {
  return {
    runs: [],
    add: (run) => {
      set((state) => {
        return {
          runs: [
            ...state.runs.filter((entry) => {
              return entry.id !== run.id
            }),
            run,
          ],
        }
      })
    },
    remove: (id) => {
      set((state) => {
        return {
          runs: state.runs.filter((entry) => {
            return entry.id !== id
          }),
        }
      })
    },
  }
})

/**
 * Running mask runs that write into one source record.
 */
export function useActiveMaskRuns(recordId: string): MaskRun[] {
  return useMaskRunStore(
    useShallow((state) => {
      return state.runs.filter((run) => {
        return run.attachedTo.recordId === recordId
      })
    }),
  )
}

/**
 * Registers the created record when it writes into a source record.
 */
export function watchMaskRun(record: ImageRecord): void {
  if (isNil(record.attachedTo)) {
    return
  }

  useMaskRunStore.getState().add({ id: record.id, attachedTo: record.attachedTo })
}
