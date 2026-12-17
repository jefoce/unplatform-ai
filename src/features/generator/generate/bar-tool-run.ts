'use client'

import { isNil } from 'lodash-es'
import { create } from 'zustand'

import type { ToolKind } from '@/core/tools/tool-kind'

interface BarToolRunState {
  runs: Partial<Record<ToolKind, string>>
  setRun: (tool: ToolKind, id: string | null) => void
}

const useBarToolRunStore = create<BarToolRunState>((set) => {
  return {
    runs: {},
    setRun: (tool, id) => {
      set((state) => {
        return { runs: { ...state.runs, [tool]: id ?? undefined } }
      })
    },
  }
})

/**
 * Remembers which run the bar started, so an upload input can show its status.
 */
export function rememberBarToolRun(tool: ToolKind, id: string): void {
  useBarToolRunStore.getState().setRun(tool, id)
}

export function forgetBarToolRun(tool: ToolKind, id: string): void {
  if (useBarToolRunStore.getState().runs[tool] !== id) {
    return
  }

  useBarToolRunStore.getState().setRun(tool, null)
}

export function useBarToolRunId(tool: ToolKind | null): string | null {
  const id = useBarToolRunStore((state) => {
    if (isNil(tool)) {
      return
    }

    return state.runs[tool]
  })

  if (isNil(id)) {
    return null
  }

  return id
}
