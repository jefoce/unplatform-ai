'use client'

import { isNil } from 'lodash-es'
import { create } from 'zustand'

import { normalizeToolInputs } from '@/core/tools/normalize-tool-inputs'
import type { ToolInputs } from '@/core/tools/tool-inputs'
import type { ToolKind } from '@/core/tools/tool-kind'
import type { ToolModeInput } from '@/core/tools/tool-mode-input'
import type { ToolOptionValue } from '@/core/tools/tool-option-spec-types'
import { toolDefaultInputs } from '@/core/tools/tool-option-specs'
import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'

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
          const source = state.sourceByTool[tool] ?? null
          const baseInputs = toolDefaultInputs(tool)
          let inputs: ToolInputs | null = null

          if (!isNil(baseInputs)) {
            inputs = normalizeToolInputs({
              kind: tool,
              inputs: baseInputs,
              source,
              previousSource: null,
            })
          }

          return { toolKind: tool, inputs, source, optionValuesBySource: {} }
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

          let inputs = state.inputs

          if (!isNil(state.inputs)) {
            inputs = normalizeToolInputs({
              kind: state.toolKind,
              inputs: state.inputs,
              source,
              previousSource: state.source,
            })
          }

          return {
            source,
            inputs,
            sourceByTool: { ...state.sourceByTool, [state.toolKind]: source },
          }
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

export type ToolModeStore = ReturnType<typeof createToolModeStore>
