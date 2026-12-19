'use client'

import { isNil } from 'lodash-es'

import {
  openToolCleanUp,
  openToolCleanUpUpload,
} from '@/features/generator/generate/open-tool-clean-up'
import type { ToolInputDisplay } from '@/features/media-picker/tool-input/tool-input-display-types'
import { checkSelectedModel } from '@/features/tools/clean-up/check-selected-model'
import { useCleanUpEngines } from '@/features/tools/clean-up/use-clean-up-engines'
import type { ToolModelDownload } from '@/features/tools/use-tool-model-download'

import type { ToolBarState } from './use-tool-bar'

interface UseToolBarCleanUpParams {
  tool: ToolBarState
  display: ToolInputDisplay
  download: ToolModelDownload
}

export interface ToolBarCleanUp {
  isReady: boolean
  handleRun: () => boolean
}

/**
 * Clean up editor entry from the bar, gated by the selected engine's model.
 */
export function useToolBarCleanUp(params: UseToolBarCleanUpParams): ToolBarCleanUp {
  const { tool, display, download } = params
  const engines = useCleanUpEngines(tool.source)
  const isReady = !isNil(display.imageItem) || !isNil(display.upload)

  const openEditor = (): void => {
    const source = engines.selected

    if (!isNil(display.upload)) {
      openToolCleanUpUpload({ upload: display.upload, source })

      return
    }

    if (!isNil(display.imageItem)) {
      openToolCleanUp({
        item: display.imageItem,
        versionId: tool.input?.versionId ?? null,
        source,
      })
    }
  }

  const handleRun = (): boolean => {
    if (!isReady) {
      return false
    }

    checkSelectedModel({ selected: engines.selected, download, onReady: openEditor })

    return true
  }

  return { isReady, handleRun }
}
