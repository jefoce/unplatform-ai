'use client'

import { isNil } from 'lodash-es'
import { create } from 'zustand'

import type { MediaKind } from '@/core/media/media-types'
import type { ToolSource } from '@/core/schemas/tool-record'
import type { ToolInputs } from '@/core/tools/tool-inputs'
import type { ToolKind } from '@/core/tools/tool-kind'
import type { ToolOptionValue } from '@/core/tools/tool-option-spec-types'
import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import { defaultToolInputs } from '@/features/generator/generate/tool-bar-body'

export interface ToolModeInput {
  source: ToolSource
  title: string
  mediaKind: MediaKind
  recordId: string | null
  versionId: string | null
}

type OptionValueMap = Record<string, ToolOptionValue>

type OptionValuesBySource = Record<string, OptionValueMap>

interface SetOptionValueParams {
  sourceKey: string
  name: string
  value: ToolOptionValue
}

export interface ToolModeState {
  toolKind: ToolKind | null
  input: ToolModeInput | null
  inputs: ToolInputs | null
  source: ToolAvailabilityEntry | null
  sourceByTool: Partial<Record<ToolKind, ToolAvailabilityEntry>>
  optionValuesBySource: OptionValuesBySource
  enter: (tool: ToolKind) => void
  exit: () => void
  setInput: (input: ToolModeInput | null) => void
  setInputs: (inputs: ToolInputs) => void
  setSource: (source: ToolAvailabilityEntry | null) => void
  setOptionValue: (params: SetOptionValueParams) => void
}

/**
 * Bar tool mode. The prompt lives in the draft store and stays untouched,
 * so leaving tool mode returns the text the user typed.
 * Options belong to one run, so entering a tool always starts at its defaults.
 */
export function createToolModeStore() {
  return create<ToolModeState>((set) => {
    return {
      toolKind: null,
      input: null,
      inputs: null,
      source: null,
      sourceByTool: {},
      optionValuesBySource: {},
      enter: (tool) => {
        // The picked input is per tab, so a tool switch keeps it.
        set((state) => {
          return {
            toolKind: tool,
            inputs: defaultToolInputs(tool),
            source: state.sourceByTool[tool] ?? null,
            optionValuesBySource: {},
          }
        })
      },
      exit: () => {
        set({ toolKind: null, input: null, inputs: null, source: null, optionValuesBySource: {} })
      },
      setInput: (input) => {
        set({ input })
      },
      setInputs: (inputs) => {
        set({ inputs })
      },
      setSource: (source) => {
        set((state) => {
          if (isNil(state.toolKind)) {
            return { source }
          }

          return { source, sourceByTool: { ...state.sourceByTool, [state.toolKind]: source } }
        })
      },
      setOptionValue: ({ sourceKey, name, value }) => {
        set((state) => {
          const existing = state.optionValuesBySource[sourceKey] ?? {}

          return {
            optionValuesBySource: {
              ...state.optionValuesBySource,
              [sourceKey]: { ...existing, [name]: value },
            },
          }
        })
      },
    }
  })
}

export const useToolModeStore = createToolModeStore()
