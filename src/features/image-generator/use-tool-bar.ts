'use client'

import { isNil } from 'lodash-es'

import { TOOL_CATALOG } from '@/core/tools/tool-catalog'
import type { ToolInputs } from '@/core/tools/tool-inputs'
import type { ToolKind } from '@/core/tools/tool-kind'
import { defaultToolInputs } from '@/features/generator/generate/tool-bar-body'
import { startToolBarRun } from '@/features/generator/generate/tool-bar-run'
import { toastError } from '@/lib/notify'
import { useAsyncAction } from '@/lib/use-async-action'

import { readToolEngines, rememberToolEngine, type ToolEngineMap } from './tool-engines'
import { type ToolModeInput, useToolModeStore } from './tool-mode-store'

const DEFAULT_ENGINE = 'builtin'

interface ToolBarState {
  toolKind: ToolKind | null
  input: ToolModeInput | null
  setInput: (input: ToolModeInput | null) => void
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

  const setInput = useToolModeStore((state) => {
    return state.setInput
  })

  let inputs: ToolInputs | null = null

  if (!isNil(toolKind)) {
    inputs = defaultToolInputs(toolKind)
  }

  const action = useAsyncAction(async () => {
    if (isNil(toolKind) || isNil(input) || isNil(inputs)) {
      return
    }

    const engine = engineOf(readToolEngines(), toolKind)

    await startToolBarRun({
      kind: toolKind,
      media: TOOL_CATALOG[toolKind].media,
      source: input.source,
      fromVersionId: input.versionId,
      inputs,
      engine,
    })

    rememberToolEngine(toolKind, engine)
  })

  const run = (): void => {
    if (isNil(toolKind) || isNil(input) || isNil(inputs)) {
      return
    }

    void action.run().catch(toastError)
  }

  return { toolKind, input, setInput, isDisabled: isNil(input) || isNil(inputs), run }
}
