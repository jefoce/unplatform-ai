'use client'

import { isEmpty, isNil } from 'lodash-es'
import { Copy, Magnet, Redo2, Scissors, SkipBack, Trash2, Type, Undo2 } from 'lucide-react'
import { useShallow } from 'zustand/react/shallow'

import { TOOL_GROUP_CLASSES } from './editor-classes'
import { deleteSelected, duplicateSelected, splitAtPlayhead } from './editor-commands'
import { useEditorStore } from './editor-store'
import { addTitle } from './new-items'
import { seekTo } from './playback-store'
import { PlayButton } from './PlayButton'
import { PreviewMenu } from './PreviewMenu'
import { TimelineZoom } from './TimelineZoom'
import { TimeText } from './TimeText'
import { showTitle } from './title/title-commands'
import { ToolButton } from './ToolButton'

function handleDelete(): void {
  deleteSelected(false)
}

function handleTitle(): void {
  addTitle()
  showTitle()
}

function handleStart(): void {
  seekTo(0)
}

/** Icon groups between the stage and the timeline, laid out like the mask toolbar. */
export function EditorToolbar() {
  const { canUndo, canRedo, hasSelection, isSnapping } = useEditorStore(
    useShallow((state) => {
      return {
        canUndo: !isEmpty(state.past),
        canRedo: !isEmpty(state.future),
        hasSelection: !isNil(state.selectedId),
        isSnapping: state.isSnapping,
      }
    }),
  )

  const { undo, redo, toggleSnapping } = useEditorStore.getState()

  return (
    <div data-editor-toolbar className="@container shrink-0">
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 max-compact:grid-cols-1">
        <div className="flex items-center gap-2">
          <div className={TOOL_GROUP_CLASSES}>
            <ToolButton label="Undo" icon={Undo2} isDisabled={!canUndo} onClick={undo} />
            <ToolButton label="Redo" icon={Redo2} isDisabled={!canRedo} onClick={redo} />
          </div>
          <div className={TOOL_GROUP_CLASSES}>
            <ToolButton label="Split" shortcut="S" icon={Scissors} onClick={splitAtPlayhead} />
            <ToolButton
              label="Duplicate"
              icon={Copy}
              isDisabled={!hasSelection}
              onClick={duplicateSelected}
            />
            <ToolButton
              label="Delete"
              icon={Trash2}
              isDisabled={!hasSelection}
              onClick={handleDelete}
            />
            <ToolButton label="Add title" icon={Type} onClick={handleTitle} />
          </div>
        </div>
        <div className={TOOL_GROUP_CLASSES}>
          <ToolButton label="Go to start" icon={SkipBack} onClick={handleStart} />
          <PlayButton />
          <TimeText />
        </div>
        <div className="flex items-center justify-end gap-2">
          <PreviewMenu />
          <div className={TOOL_GROUP_CLASSES}>
            <ToolButton
              label="Snapping"
              shortcut="N"
              icon={Magnet}
              isActive={isSnapping}
              onClick={toggleSnapping}
            />
          </div>
          <TimelineZoom />
        </div>
      </div>
    </div>
  )
}
