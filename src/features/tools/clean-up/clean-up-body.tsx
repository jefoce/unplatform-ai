'use client'

import { useState } from 'react'

import { cn } from '@/lib/cn'

import { MaskActionBar } from '../mask/mask-action-bar'
import { MaskDiscardDialog } from '../mask/mask-discard-dialog'
import { MaskEditStage } from '../mask/mask-edit-stage'
import type { MaskEditorState } from '../mask/mask-editor-state'
import { ModelDownloadDialog } from '../model-download-dialog'
import { CleanUpFooter } from './clean-up-footer'
import { useCleanUpEngines } from './use-clean-up-engines'
import { useCleanUpRun } from './use-clean-up-run'

interface CleanUpBodyProps {
  editor: MaskEditorState
}

/**
 * Clean up shell: mask stage, tools, engine picker and run actions.
 */
export function CleanUpBody(props: CleanUpBodyProps) {
  const { editor } = props
  const engines = useCleanUpEngines()
  const [downloadModelId, setDownloadModelId] = useState<string | null>(null)
  const [isDownloadOpen, setIsDownloadOpen] = useState(false)

  const run = useCleanUpRun({
    target: editor.target,
    masks: editor.masks,
    hasContent: editor.hasContent,
    selected: engines.selected,
  })

  const handleDownload = (modelId: string): void => {
    setDownloadModelId(modelId)
    setIsDownloadOpen(true)
  }

  const handleDownloadOpenChange = (isOpen: boolean): void => {
    setIsDownloadOpen(isOpen)

    if (!isOpen) {
      setDownloadModelId(null)
    }
  }

  const handleDownloadReady = (): void => {
    handleDownloadOpenChange(false)
  }

  const handleCancel = (): void => {
    if (run.isRunning) {
      run.onCancel()

      return
    }

    editor.onCancel()
  }

  return (
    <div data-clean-up-editor className="flex size-full min-h-0 flex-col gap-2">
      <div
        className={cn(
          'flex min-h-0 flex-1 flex-col gap-2',
          run.isRunning && 'pointer-events-none opacity-60',
        )}
      >
        <div className="min-h-0 flex-1">
          <MaskEditStage editor={editor} onDropRef={handleDropRef} />
        </div>

        <MaskActionBar editor={editor} />
      </div>

      <CleanUpFooter
        engines={engines}
        run={run}
        onCancel={handleCancel}
        onDownload={handleDownload}
      />

      <MaskDiscardDialog
        isOpen={editor.isDiscardOpen}
        onOpenChange={editor.onKeepEditing}
        onKeepEditing={editor.onKeepEditing}
        onDiscard={editor.onDiscard}
      />

      {isDownloadOpen && (
        <ModelDownloadDialog
          role="inpaint"
          modelId={downloadModelId}
          onOpenChange={handleDownloadOpenChange}
          onReady={handleDownloadReady}
        />
      )}
    </div>
  )
}

function handleDropRef(): void {
  // Clean up adds no reference areas
}
