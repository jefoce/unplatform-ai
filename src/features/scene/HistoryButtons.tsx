'use client'

import { isEmpty } from 'lodash-es'
import { Redo2, Undo2 } from 'lucide-react'

import { redoScene, undoScene, useSceneStore } from './scene-store'
import { ToolButton } from './ToolButton'
import { ToolGroup } from './ToolGroup'

export function HistoryButtons() {
  const canUndo = useSceneStore((state) => {
    return !isEmpty(state.past)
  })

  const canRedo = useSceneStore((state) => {
    return !isEmpty(state.future)
  })

  return (
    <ToolGroup label="History">
      <ToolButton label="Undo" isDisabled={!canUndo} onClick={undoScene}>
        <Undo2 size={14} aria-hidden />
      </ToolButton>
      <ToolButton label="Redo" isDisabled={!canRedo} onClick={redoScene}>
        <Redo2 size={14} aria-hidden />
      </ToolButton>
    </ToolGroup>
  )
}
