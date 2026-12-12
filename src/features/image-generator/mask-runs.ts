'use client'

import { isNil } from 'lodash-es'
import { create } from 'zustand'

import type { AttachedTo, ImageRecord } from '@/core/schemas/image-record'

interface MaskRun {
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
 * Registers the created record when it writes into a source record.
 */
export function watchMaskRun(record: ImageRecord): void {
  if (isNil(record.attachedTo)) {
    return
  }

  useMaskRunStore.getState().add({ id: record.id, attachedTo: record.attachedTo })
}
