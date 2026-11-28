'use client'

import { create } from 'zustand'

import type { MediaKind } from '@/core/media/media-types'
import type { ToolSource } from '@/core/schemas/tool-record'
import type { ToolInputs } from '@/core/tools/tool-inputs'
import type { ToolKind } from '@/core/tools/tool-kind'
import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import { defaultToolInputs } from '@/features/generator/generate/tool-bar-body'

export interface ToolModeInput {
  source: ToolSource
  title: string
  mediaKind: MediaKind
  recordId: string | null
  versionId: string | null
}

export interface ToolModeState {
  toolKind: ToolKind | null
  input: ToolModeInput | null
  inputs: ToolInputs | null
  source: ToolAvailabilityEntry | null
  enter: (tool: ToolKind) => void
  exit: () => void
  setInput: (input: ToolModeInput | null) => void
  setInputs: (inputs: ToolInputs) => void
  setSource: (source: ToolAvailabilityEntry | null) => void
}

/**
 * Bar tool mode. The prompt lives in the draft store and stays untouched,
 * so leaving tool mode returns the text the user typed.
 */
export function createToolModeStore() {
  return create<ToolModeState>((set) => {
    return {
      toolKind: null,
      input: null,
      inputs: null,
      source: null,
      enter: (tool) => {
        set({ toolKind: tool, input: null, inputs: defaultToolInputs(tool), source: null })
      },
      exit: () => {
        set({ toolKind: null, input: null, inputs: null, source: null })
      },
      setInput: (input) => {
        set({ input })
      },
      setInputs: (inputs) => {
        set({ inputs })
      },
      setSource: (source) => {
        set({ source })
      },
    }
  })
}

export const useToolModeStore = createToolModeStore()
