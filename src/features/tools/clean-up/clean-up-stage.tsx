'use client'

import { Spinner } from '@/ui/Spinner'

import { MaskActionBar } from '../mask/mask-action-bar'
import { MaskEditStage } from '../mask/mask-edit-stage'
import type { MaskEditorState } from '../mask/mask-editor-state'
import type { CleanUpPreviewState } from './use-clean-up-preview'

interface CleanUpStageProps {
  editor: MaskEditorState
  preview: CleanUpPreviewState
  isBuiltin: boolean
}

/**
 * Stage and toolbar. Preview results replace the stage image and own
 * Undo and Redo, while the toolbar stays usable during a run.
 */
export function CleanUpStage(props: CleanUpStageProps) {
  const { editor, preview, isBuiltin } = props

  const handleStrokeMask = (mask: Uint8Array): void => {
    editor.onStrokeMask(mask)
    preview.onEditEnd(mask)
  }

  let stageEditor = editor

  if (isBuiltin) {
    stageEditor = {
      ...editor,
      src: preview.stageSrc ?? editor.src,
      canUndo: preview.canUndo,
      canRedo: preview.canRedo,
      onUndo: preview.undo,
      onRedo: preview.redo,
      onStrokeMask: handleStrokeMask,
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="relative min-h-0 flex-1">
        <MaskEditStage
          editor={stageEditor}
          onDropRef={handleDropRef}
          onDelete={stageEditor.onDeleteArea}
        />

        {preview.isRunning && (
          <div
            data-clean-up-progress
            className="pointer-events-none absolute inset-0 flex items-center justify-center"
          >
            <div className="flex items-center gap-2 rounded-control glass px-3 py-2 text-sm">
              <Spinner size={16} />
              Cleaning up
            </div>
          </div>
        )}
      </div>

      <MaskActionBar editor={stageEditor} />
    </div>
  )
}

function handleDropRef(): void {
  // Clean up adds no reference areas
}
