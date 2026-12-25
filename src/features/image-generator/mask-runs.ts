'use client'

import { isNil } from 'lodash-es'
import { create } from 'zustand'
import { useShallow } from 'zustand/react/shallow'

import type { ProviderKindId } from '@/core/providers/types'
import type { AttachedTo } from '@/core/schemas/attached-to'
import type { ImageGenerationInput, ImageRecord } from '@/core/schemas/image-record'

export interface MaskRun {
  id: string
  attachedTo: AttachedTo
  input: ImageGenerationInput
  provider: ProviderKindId
  estimatedUsd: number | null
  isFailed: boolean
  error: string | null
  graceNotBefore: string | null
}

export interface MaskRunFailParams {
  id: string
  error: string | null
}

interface MaskRunsStore {
  runs: MaskRun[]
  add: (run: MaskRun) => void
  remove: (id: string) => void
  fail: (params: MaskRunFailParams) => void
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
    fail: (params) => {
      const { id, error } = params

      set((state) => {
        return {
          runs: state.runs.map((entry) => {
            if (entry.id !== id) {
              return entry
            }

            return { ...entry, isFailed: true, error }
          }),
        }
      })
    },
  }
})

/**
 * Mask runs that write into one source record, running or failed.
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

  const isGrace = record.status === 'submitting' && record.submit?.stage === 'grace'
  let graceNotBefore: string | null = null

  if (isGrace) {
    graceNotBefore = record.submit?.notBefore ?? null
  }

  useMaskRunStore.getState().add({
    id: record.id,
    attachedTo: record.attachedTo,
    input: record.input,
    provider: record.provider,
    estimatedUsd: record.cost.estimatedUsd,
    isFailed: false,
    error: null,
    graceNotBefore,
  })
}
