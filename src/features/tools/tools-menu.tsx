'use client'

import type { ToolAvailability } from '@/core/edits/tool-availability'
import type { ToolKind } from '@/core/tools/tool-kind'

import { toolMenuItems } from './tool-menu-items'
import { ToolsMenuRow } from './tools-menu-row'

interface ToolsMenuProps {
  isVideo: boolean
  availability: ToolAvailability
  onSelect: (tool: ToolKind) => void
}

/**
 * Stage Tools menu, one row per tool the current media kind supports.
 */
export function ToolsMenu(props: ToolsMenuProps) {
  const { isVideo, availability } = props
  const items = toolMenuItems({ isVideo })

  return (
    <div role="menu" aria-label="Tools" data-tools-menu className="w-64 space-y-1">
      <p className="px-2 pt-1 text-xxs font-medium text-fg-3">Tools</p>

      {items.map((item) => {
        const state = availability[item.kind]

        return <ToolsMenuRow key={item.kind} item={item} state={state} onSelect={props.onSelect} />
      })}
    </div>
  )
}
