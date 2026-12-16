'use client'

import { isNil } from 'lodash-es'

import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'

import type { MaskEditorState } from '../mask/mask-editor-state'
import { useEscapeCancel } from '../use-panel-keydown'
import type { ToolModelDownload } from '../use-tool-model-download'
import { CleanUpFooter } from './clean-up-footer'
import type { CleanUpEnginesState } from './use-clean-up-engines'
import type { CleanUpPreviewState } from './use-clean-up-preview'
import type { CleanUpRunState } from './use-clean-up-run'

interface CleanUpActionsProps {
  editor: MaskEditorState
  engines: CleanUpEnginesState
  preview: CleanUpPreviewState
  run: CleanUpRunState
  download: ToolModelDownload
  isBuiltin: boolean
}

interface CheckSelectedModelParams {
  selected: ToolAvailabilityEntry | null
  download: ToolModelDownload
  onReady: () => void
}

function checkSelectedModel(params: CheckSelectedModelParams): void {
  const { selected, download, onReady } = params
  let modelIds: string[] = []

  if (!isNil(selected) && selected.engine === 'builtin') {
    modelIds = [selected.modelId]
  }

  download.check({ modelIds, onReady })
}

/**
 * Footer actions with the inline error slot. Apply stores the preview for a
 * built-in engine and runs the custom path otherwise.
 */
export function CleanUpActions(props: CleanUpActionsProps) {
  const { editor, engines, preview, run, download, isBuiltin } = props
  const isBusy = preview.isApplying || run.isRunning
  const hasResult = isBuiltin ? preview.hasResult : editor.hasContent
  const canApply = hasResult && !isBusy

  useEscapeCancel(preview.cancel, preview.isApplying)
  useEscapeCancel(run.onCancel, run.isRunning)

  const handleRun = (): void => {
    checkSelectedModel({ selected: engines.selected, download, onReady: run.onRun })
  }

  const handleApply = (): void => {
    if (!isBuiltin) {
      handleRun()

      return
    }

    void preview.apply()
  }

  const handleDownload = (modelId: string): void => {
    download.openFor([modelId])
  }

  const handleCancel = (): void => {
    if (run.isRunning) {
      run.onCancel()

      return
    }

    preview.cancel()
    editor.onCancel()
  }

  return (
    <CleanUpFooter
      engines={engines}
      error={preview.error}
      hint={preview.hint}
      canApply={canApply}
      isApplying={isBusy}
      onApply={handleApply}
      onCancel={handleCancel}
      onDownload={handleDownload}
    />
  )
}
