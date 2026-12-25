'use client'

import { isEmpty, isNil } from 'lodash-es'
import { Copy, Magnet, Redo2, Scissors, Trash2, Undo2 } from 'lucide-react'
import { useShallow } from 'zustand/react/shallow'

import { TOOL_GROUP_CLASSES } from './editor-classes'
import { deleteSelected, duplicateSelected, splitAtPlayhead } from './editor-commands'
import { useEditorStore } from './editor-store'
import { PlayButton } from './PlayButton'
import { PreviewMenu } from './PreviewMenu'
import { TextMenu } from './TextMenu'
import { TimelineZoom } from './TimelineZoom'
import { TimeText } from './TimeText'
import { ToolButton } from './ToolButton'

function handleDelete(): void {
  deleteSelected(false)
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
            <TextMenu />
          </div>
        </div>
        <div className={TOOL_GROUP_CLASSES}>
          <PlayButton />
          <TimeText />
          <PreviewMenu />
        </div>
        <div className="flex items-center justify-end gap-2">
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
