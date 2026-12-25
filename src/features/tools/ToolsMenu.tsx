'use client'

import type { ToolAvailability } from '@/core/edits/tool-availability'

import { type PanelKind, SOUND_PANEL } from './panel-kind'
import { SOUND_ITEM } from './sound/sound-panel-item'
import { toolMenuItems } from './tool-menu-items'
import { ToolsMenuItem } from './ToolsMenuItem'
import { ToolsMenuRow } from './ToolsMenuRow'

interface ToolsMenuProps {
  isVideo: boolean
  availability: ToolAvailability
  onSelect: (tool: PanelKind) => void
}

/**
 * Stage Tools menu, one row per tool the current media kind supports.
 */
export function ToolsMenu(props: ToolsMenuProps) {
  const { isVideo, availability } = props
  const items = toolMenuItems({ isVideo })

  const handleSound = () => {
    props.onSelect(SOUND_PANEL)
  }

  return (
    <div role="menu" aria-label="Tools" data-tools-menu className="w-64 space-y-1">
      <p className="px-2 pt-1 text-xxs font-medium text-fg-3">Tools</p>

      {items.map((item) => {
        const state = availability[item.kind]

        return <ToolsMenuRow key={item.kind} item={item} state={state} onSelect={props.onSelect} />
      })}

      {isVideo && (
        <ToolsMenuItem
          value={SOUND_PANEL}
          demoTool={SOUND_PANEL}
          icon={SOUND_ITEM.icon}
          label={SOUND_ITEM.label}
          isDisabled={false}
          reason={null}
          onSelect={handleSound}
        />
      )}
    </div>
  )
}
