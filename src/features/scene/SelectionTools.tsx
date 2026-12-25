'use client'

import { isNil } from 'lodash-es'
import { ArrowDownToLine, Copy, Magnet, Trash2 } from 'lucide-react'

import { toggleFloor } from './floor-actions'
import { useSceneStore } from './scene-store'
import { deleteSelected, duplicateSelected } from './selection-actions'
import { ToolButton } from './ToolButton'
import { ToolGroup } from './ToolGroup'
import { toggleSnap } from './use-scene-keys'

/** Switches for moving objects, and what to do with the selected ones. */
export function SelectionTools() {
  const isSnapping = useSceneStore((state) => {
    return state.isSnapping
  })

  const isAboveFloor = useSceneStore((state) => {
    return state.isAboveFloor
  })

  const hasSelection = useSceneStore((state) => {
    return !isNil(state.selectedId)
  })

  return (
    <ToolGroup label="Selection">
      <ToolButton
        tone="switch"
        label="Snap to grid"
        shortcut="G"
        isActive={isSnapping}
        onClick={toggleSnap}
      >
        <Magnet size={14} aria-hidden />
      </ToolButton>
      <ToolButton
        tone="switch"
        label="Stay above the floor"
        shortcut="F"
        isActive={isAboveFloor}
        onClick={toggleFloor}
      >
        <ArrowDownToLine size={14} aria-hidden />
      </ToolButton>
      <ToolButton
        label="Duplicate"
        shortcut="⌘D"
        isDisabled={!hasSelection}
        onClick={duplicateSelected}
      >
        <Copy size={14} aria-hidden />
      </ToolButton>
      <ToolButton label="Delete" isDisabled={!hasSelection} onClick={deleteSelected}>
        <Trash2 size={14} aria-hidden />
      </ToolButton>
    </ToolGroup>
  )
}
