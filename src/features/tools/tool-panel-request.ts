'use client'

import { isNil } from 'lodash-es'
import { create } from 'zustand'

import type { ToolKind } from '@/core/edits/tool-availability'

export interface ToolPanelRequest {
  recordId: string
  tool: ToolKind
}

interface ToolPanelRequestState {
  request: ToolPanelRequest | null
  open: (request: ToolPanelRequest) => void
  take: (recordId: string) => ToolPanelRequest | null
  clear: () => void
}

/**
 * One pending panel request from a record menu, consumed by the stage Tools pill.
 */
export const useToolPanelRequestStore = create<ToolPanelRequestState>((set, get) => {
  return {
    request: null,
    open: (request) => {
      set({ request })
    },
    take: (recordId) => {
      const { request } = get()

      if (isNil(request) || request.recordId !== recordId) {
        return null
      }

      set({ request: null })

      return request
    },
    clear: () => {
      set({ request: null })
    },
  }
})
