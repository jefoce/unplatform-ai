'use client'

import { isNil } from 'lodash-es'

import { cn } from '@/lib/cn'

import { MaskActionBar } from '../mask/mask-action-bar'
import { MaskDiscardDialog } from '../mask/mask-discard-dialog'
import { MaskEditStage } from '../mask/mask-edit-stage'
import type { MaskEditorState } from '../mask/mask-editor-state'
import { toolActivityOwnerOf } from '../tool-activity-store'
import { ToolDownloadSection } from '../tool-download-section'
import { useToolModelDownload } from '../use-tool-model-download'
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

  const download = useToolModelDownload({
    owner: toolActivityOwnerOf({ toolKind: 'clean_up', target: editor.target }),
  })

  const run = useCleanUpRun({
    target: editor.target,
    masks: editor.masks,
    hasContent: editor.hasContent,
    selected: engines.selected,
    download,
  })

  const handleRun = (): void => {
    const selected = engines.selected
    let modelIds: string[] = []

    if (!isNil(selected) && selected.engine === 'builtin') {
      modelIds = [selected.modelId]
    }

    download.check({ modelIds, onReady: run.onRun })
  }

  const handleDownload = (modelId: string): void => {
    download.openFor([modelId])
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
        onRun={handleRun}
        onCancel={handleCancel}
        onDownload={handleDownload}
      />

      <MaskDiscardDialog
        isOpen={editor.isDiscardOpen}
        onOpenChange={editor.onKeepEditing}
        onKeepEditing={editor.onKeepEditing}
        onDiscard={editor.onDiscard}
      />

      <ToolDownloadSection title="Download Clean up model?" download={download} />
    </div>
  )
}

function handleDropRef(): void {
  // Clean up adds no reference areas
}
