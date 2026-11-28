'use client'

import { create } from 'zustand'

import type { MediaKind } from '@/core/media/media-types'
import type { ToolSource } from '@/core/schemas/tool-record'
import type { ToolKind } from '@/core/tools/tool-kind'

export interface ToolModeInput {
  source: ToolSource
  title: string
  mediaKind: MediaKind
  recordId: string | null
  versionId: string | null
}

interface ToolModeState {
  toolKind: ToolKind | null
  input: ToolModeInput | null
  enter: (tool: ToolKind) => void
  exit: () => void
  setInput: (input: ToolModeInput | null) => void
}

/**
 * Bar tool mode. The prompt lives in the draft store and stays untouched,
 * so leaving tool mode returns the text the user typed.
 */
export const useToolModeStore = create<ToolModeState>((set) => {
  return {
    toolKind: null,
    input: null,
    enter: (tool) => {
      set({ toolKind: tool, input: null })
    },
    exit: () => {
      set({ toolKind: null, input: null })
    },
    setInput: (input) => {
      set({ input })
    },
  }
})
