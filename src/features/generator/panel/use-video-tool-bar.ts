'use client'

import { isNil } from 'lodash-es'

import type { ToolKind } from '@/core/tools/tool-kind'
import { buildToolOptions } from '@/core/tools/tool-option-request'
import { toolEngineKey } from '@/core/tools/tool-option-specs'
import { sourceBinding, toolInputsWithSource } from '@/features/generator/generate/tool-bar-body'
import { startToolBarRun } from '@/features/generator/generate/tool-bar-run'
import { useGeneratorStore } from '@/features/generator/store/store'
import {
  readToolEngines,
  rememberToolEngine,
  type ToolEngineMap,
} from '@/features/image-generator/tool-engines'
import type { ToolModeInput } from '@/features/image-generator/tool-mode-store'
import { notifyToolQueued, toastError } from '@/lib/notify'

import { useVideoToolModeStore } from './video-tool-mode-store'

function remembersEngine(map: ToolEngineMap, toolKind: ToolKind): 'builtin' | 'custom' {
  const engine = map[toolKind]

  if (isNil(engine)) {
    return 'builtin'
  }

  return engine
}

export interface VideoToolBar {
  toolKind: ToolKind | null
  input: ToolModeInput | null
  recordId: string | null
  priceUsd: number | null
  isDisabled: boolean
  run: () => void
}

/**
 * Run state for the video panel tool mode. Bar parameters stay at defaults.
 */
export function useVideoToolBar(): VideoToolBar {
  const toolKind = useVideoToolModeStore((state) => {
    return state.toolKind
  })

  const input = useVideoToolModeStore((state) => {
    return state.input
  })

  const inputs = useVideoToolModeStore((state) => {
    return state.inputs
  })

  const source = useVideoToolModeStore((state) => {
    return state.source
  })

  const run = (): void => {
    if (isNil(toolKind) || isNil(input) || isNil(inputs)) {
      return
    }

    const kind = toolKind
    const engine = source?.engine ?? remembersEngine(readToolEngines(), kind)
    const runInputs = toolInputsWithSource(inputs, source)
    const extraValues = useVideoToolModeStore.getState().optionValuesBySource[toolEngineKey(source)]
    const toolOptions = buildToolOptions({ kind, source, inputs: runInputs, extraValues })

    void startToolBarRun({
      kind,
      media: input.mediaKind,
      source: input.source,
      fromVersionId: input.versionId,
      inputs: runInputs,
      engine,
      tab: useGeneratorStore.getState().tab,
      binding: sourceBinding(source),
      toolOptions,
    })
      .then(({ isDuplicate }) => {
        rememberToolEngine(kind, engine)

        notifyToolQueued({ kind, isDuplicate })
      })
      .catch(toastError)
  }

  const hasRun = !isNil(toolKind) && !isNil(input) && !isNil(inputs)

  let recordId: string | null = null

  if (!isNil(input)) {
    recordId = input.recordId
  }

  return {
    toolKind,
    input,
    recordId,
    priceUsd: source?.priceUsd ?? null,
    isDisabled: !hasRun,
    run,
  }
}
