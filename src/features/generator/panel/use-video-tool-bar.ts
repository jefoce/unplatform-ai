'use client'

import { isNil } from 'lodash-es'

import { toolInputsWithSource } from '@/core/tools/normalize-tool-inputs'
import type { ToolKind } from '@/core/tools/tool-kind'
import type { ToolModeInput } from '@/core/tools/tool-mode-input'
import { buildToolOptions } from '@/core/tools/tool-option-request'
import { toolEngineKey } from '@/core/tools/tool-option-specs'
import { startToolBarRun } from '@/features/generator/generate/tool-bar-run'
import { useGeneratorStore } from '@/features/generator/store/store'
import { sourceBinding } from '@/features/shared/tool-bar-body'
import { rememberToolEngine } from '@/features/shared/tool-engines'
import { openGradeForInput } from '@/features/tools/grade/grade-editor-store'
import { notifyToolQueued, toastError } from '@/lib/notify'

import { useVideoToolModeStore } from './video-tool-mode-store'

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

  const canStart = !isNil(inputs) || toolKind === 'grade'
  const hasRun = !isNil(toolKind) && !isNil(input) && canStart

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
