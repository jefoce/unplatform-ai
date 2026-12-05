'use client'

import { isNil } from 'lodash-es'
import { toast } from 'sonner'

import { TOOL_CATALOG } from '@/core/tools/tool-catalog'
import type { ToolKind } from '@/core/tools/tool-kind'
import { sourceBinding, toolInputsWithSource } from '@/features/generator/generate/tool-bar-body'
import { startToolBarRun } from '@/features/generator/generate/tool-bar-run'
import {
  readToolEngines,
  rememberToolEngine,
  type ToolEngineMap,
} from '@/features/image-generator/tool-engines'
import type { ToolModeInput } from '@/features/image-generator/tool-mode-store'
import { toastError } from '@/lib/notify'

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

    void startToolBarRun({
      kind,
      media: input.mediaKind,
      source: input.source,
      fromVersionId: input.versionId,
      inputs: toolInputsWithSource(inputs, source),
      engine,
      binding: sourceBinding(source),
    })
      .then(({ isDuplicate }) => {
        rememberToolEngine(kind, engine)

        if (isDuplicate) {
          toast('Already queued')

          return
        }

        toast.success(`${TOOL_CATALOG[kind].verb} queued`)
      })
      .catch(toastError)
  }

  const hasRun = !isNil(toolKind) && !isNil(input) && !isNil(inputs)

  let recordId: string | null = null

  if (!isNil(input)) {
    recordId = input.recordId
  }

  return { toolKind, input, recordId, isDisabled: !hasRun, run }
}
