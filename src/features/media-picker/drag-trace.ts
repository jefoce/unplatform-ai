'use client'

import { isNil } from 'lodash-es'
import { z } from 'zod'
import { create } from 'zustand'

import { readLocal } from '@/lib/local-store'
import { STORAGE_KEYS } from '@/lib/storage-keys'

export const DRAG_TRACE_KEY = STORAGE_KEYS.debugDrag

const TRACE_LIMIT = 8
const TraceFlagSchema = z.boolean()

interface DragTraceEntry {
  id: number
  name: string
  types: string[]
}

interface DragTraceState {
  entries: DragTraceEntry[]
  push: (entry: DragTraceEntry) => void
  clear: () => void
}

let nextId = 1

/**
 * Drag events recorded while the debug flag is on.
 */
export const useDragTraceStore = create<DragTraceState>((set) => {
  return {
    entries: [],
    push: (entry) => {
      set((state) => {
        const last = state.entries.at(-1)

        if (!isNewEvent(last, entry)) {
          return {}
        }

        return { entries: [...state.entries, entry].slice(-TRACE_LIMIT) }
      })
    },
    clear: () => {
      set({ entries: [] })
    },
  }
})

function isNewEvent(last: DragTraceEntry | undefined, next: DragTraceEntry): boolean {
  if (isNil(last)) {
    return true
  }

  return last.name !== next.name || last.types.join() !== next.types.join()
}

/**
 * True in development when the debug drag flag is set.
 */
export function isDragTraceEnabled(): boolean {
  if (process.env.NODE_ENV === 'production') {
    return false
  }

  return readLocal(DRAG_TRACE_KEY, TraceFlagSchema).value === true
}

/**
 * Records one drag event and its data transfer types when tracing is on.
 */
export function traceDrag(name: string, dataTransfer: DataTransfer | null): void {
  if (!isDragTraceEnabled()) {
    return
  }

  let types: string[] = []

  if (!isNil(dataTransfer)) {
    types = [...dataTransfer.types]
  }

  useDragTraceStore.getState().push({ id: nextId, name, types })
  nextId += 1
}
