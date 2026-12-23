'use client'

import { isEmpty } from 'lodash-es'
import { create } from 'zustand'

interface MaskTextLockStore {
  openIds: string[]
  setAreaOpen: (id: string, isOpen: boolean) => void
}

/**
 * Area ids whose text popover is open, so the stage ignores input while typing.
 */
export const useMaskTextLockStore = create<MaskTextLockStore>((set) => {
  return {
    openIds: [],
    setAreaOpen: (id, isOpen) => {
      set((state) => {
        const rest = state.openIds.filter((entry) => {
          return entry !== id
        })

        if (isOpen) {
          return { openIds: [...rest, id] }
        }

        return { openIds: rest }
      })
    },
  }
})

export function useIsMaskTextOpen(): boolean {
  return useMaskTextLockStore((state) => {
    return !isEmpty(state.openIds)
  })
}
