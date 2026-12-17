'use client'

import { isNil } from 'lodash-es'
import { create } from 'zustand'

import type { UploadsById } from '@/core/api/uploads'
import type { UploadItem } from '@/core/schemas/upload-item'

export interface MaskRefItem {
  id: string
  label: string
  src: string
  upload: UploadItem
}

interface MaskRefsStore {
  items: MaskRefItem[]
  setItems: (items: MaskRefItem[]) => void
  add: (item: MaskRefItem) => void
  remove: (id: string) => void
}

/**
 * References available in the open mask editor.
 */
export const useMaskRefsStore = create<MaskRefsStore>((set) => {
  return {
    items: [],
    setItems: (items) => {
      set({ items })
    },
    add: (item) => {
      set((state) => {
        if (
          state.items.some((existing) => {
            return existing.id === item.id
          })
        ) {
          return state
        }

        return { items: [...state.items, item] }
      })
    },
    remove: (id) => {
      set((state) => {
        return {
          items: state.items.filter((item) => {
            return item.id !== id
          }),
        }
      })
    },
  }
})

/**
 * Attachment map for the picker, from the refs that carry an upload.
 */
export function refsUploadsById(items: MaskRefItem[]): UploadsById {
  const map: UploadsById = {}

  for (const item of items) {
    if (!isNil(item.upload)) {
      map[item.id] = item.upload
    }
  }

  return map
}
