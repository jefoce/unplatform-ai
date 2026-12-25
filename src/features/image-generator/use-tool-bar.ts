'use client'

import { useCallback } from 'react'
import { isNil } from 'lodash-es'

import { toolInputsWithSource } from '@/core/tools/normalize-tool-inputs'
import { TOOL_CATALOG } from '@/core/tools/tool-catalog'
import type { ToolInputs } from '@/core/tools/tool-inputs'
import type { ToolKind } from '@/core/tools/tool-kind'
import type { ToolModeInput } from '@/core/tools/tool-mode-input'
import { buildToolOptions } from '@/core/tools/tool-option-request'
import { toolEngineKey } from '@/core/tools/tool-option-specs'
import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import { startToolBarRun } from '@/features/generator/generate/tool-bar-run'
import { sourceBinding } from '@/features/shared/tool-bar-body'
import { rememberToolEngine } from '@/features/shared/tool-engines'
import { openGradeForInput } from '@/features/tools/grade/grade-editor-store'
import { notifyToolQueued, toastError } from '@/lib/notify'

import { useImageToolModeStore } from './image-tool-mode-store'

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

/**
 * Tool-mode state for the image prompt bar.
 */
export function useToolBar(): ToolBarState {
  const toolKind = useImageToolModeStore((state) => {
    return state.toolKind
  })

  const input = useImageToolModeStore((state) => {
    return state.input
  })

  const inputs = useImageToolModeStore((state) => {
    return state.inputs
  })

  const source = useImageToolModeStore((state) => {
    return state.source
  })

  const setInput = useImageToolModeStore((state) => {
    return state.setInput
  })

  const setInputs = useImageToolModeStore((state) => {
    return state.setInputs
  })

  const setSource = useImageToolModeStore((state) => {
    return state.setSource
  })

  const run = (): void => {
    if (toolKind === 'grade' && !isNil(input)) {
      openGradeForInput(input)

      return
    }

    if (isNil(toolKind) || isNil(input) || isNil(inputs)) {
      return
    }

    const kind = toolKind
    const engine = source?.engine === 'custom' ? 'custom' : 'builtin'
    const runInputs = toolInputsWithSource(inputs, source)
    const extraValues = useImageToolModeStore.getState().optionValuesBySource[toolEngineKey(source)]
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
    isDisabled: isNil(input) || (isNil(inputs) && toolKind !== 'grade'),
    run,
  }
}
