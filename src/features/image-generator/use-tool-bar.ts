'use client'

import { useCallback } from 'react'
import { isNil } from 'lodash-es'

import { TOOL_CATALOG } from '@/core/tools/tool-catalog'
import type { ToolInputs } from '@/core/tools/tool-inputs'
import type { ToolKind } from '@/core/tools/tool-kind'
import { buildToolOptions } from '@/core/tools/tool-option-request'
import { toolEngineKey } from '@/core/tools/tool-option-specs'
import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import { sourceBinding, toolInputsWithSource } from '@/features/generator/generate/tool-bar-body'
import { startToolBarRun } from '@/features/generator/generate/tool-bar-run'
import { notifyToolQueued, toastError } from '@/lib/notify'

import { readToolEngines, rememberToolEngine, type ToolEngineMap } from './tool-engines'
import { type ToolModeInput, useToolModeStore } from './tool-mode-store'

const DEFAULT_ENGINE = 'builtin'

export interface ToolBarState {
  toolKind: ToolKind | null
  input: ToolModeInput | null
  inputs: ToolInputs | null
  source: ToolAvailabilityEntry | null
  setInput: (input: ToolModeInput | null) => void
  clearInput: () => void
  setInputs: (inputs: ToolInputs) => void
  setSource: (source: ToolAvailabilityEntry | null) => void
  isDisabled: boolean
  run: () => void
}

function engineOf(engines: ToolEngineMap, tool: ToolKind): 'builtin' | 'custom' {
  return engines[tool] ?? DEFAULT_ENGINE
}

/**
 * Tool-mode state for the image prompt bar.
 */
export function useToolBar(): ToolBarState {
  const toolKind = useToolModeStore((state) => {
    return state.toolKind
  })

  const input = useToolModeStore((state) => {
    return state.input
  })

  const inputs = useToolModeStore((state) => {
    return state.inputs
  })

  const source = useToolModeStore((state) => {
    return state.source
  })

  const setInput = useToolModeStore((state) => {
    return state.setInput
  })

  const setInputs = useToolModeStore((state) => {
    return state.setInputs
  })

  const setSource = useToolModeStore((state) => {
    return state.setSource
  })

  const run = (): void => {
    if (isNil(toolKind) || isNil(input) || isNil(inputs)) {
      return
    }

    const kind = toolKind
    const engine = source?.engine ?? engineOf(readToolEngines(), kind)
    const runInputs = toolInputsWithSource(inputs, source)
    const extraValues = useToolModeStore.getState().optionValuesBySource[toolEngineKey(source)]
    const toolOptions = buildToolOptions({ kind, source, inputs: runInputs, extraValues })

    void startToolBarRun({
      kind,
      media: TOOL_CATALOG[kind].media,
      source: input.source,
      fromVersionId: input.versionId,
      inputs: runInputs,
      engine,
      binding: sourceBinding(source),
      toolOptions,
    })
      .then(({ isDuplicate }) => {
        rememberToolEngine(kind, engine)

        notifyToolQueued({ kind, isDuplicate })
      })
      .catch(toastError)
  }

  const clearInput = useCallback(() => {
    setInput(null)
  }, [setInput])

  return {
    toolKind,
    input,
    inputs,
    source,
    setInput,
    clearInput,
    setInputs,
    setSource,
    isDisabled: isNil(input) || isNil(inputs),
    run,
  }
}
