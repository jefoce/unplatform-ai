'use client'

import { Move3d, PersonStanding, Rotate3d, Scale3d, Video } from 'lucide-react'

import { HistoryButtons } from './HistoryButtons'
import { JointControls } from './JointControls'
import { pickTool } from './scene-actions'
import { useSceneStore } from './scene-store'
import { SelectionTools } from './SelectionTools'
import { ToolButton } from './ToolButton'
import { ToolGroup } from './ToolGroup'
import { toggleView } from './use-scene-keys'

const TOOLS = [
  { tool: 'translate', label: 'Move', shortcut: 'W', Icon: Move3d },
  { tool: 'rotate', label: 'Turn', shortcut: 'E', Icon: Rotate3d },
  { tool: 'scale', label: 'Size', shortcut: 'R', Icon: Scale3d },
  { tool: 'pose', label: 'Pose joints', shortcut: 'P', Icon: PersonStanding },
] as const

/** Tool row under the picture, in the same groups as the mask editor. */
export function SceneToolbar() {
  const tool = useSceneStore((state) => {
    return state.tool
  })

  const isShot = useSceneStore((state) => {
    return state.view === 'shot'
  })

  return (
    <div
      data-scene-toolbar
      className="flex w-full shrink-0 flex-wrap items-center justify-center gap-2"
    >
      <ToolGroup label="Tools">
        {TOOLS.map(({ tool: item, label, shortcut, Icon }) => {
          const handlePick = () => {
            pickTool(item)
          }

          return (
            <ToolButton
              key={item}
              label={label}
              shortcut={shortcut}
              isActive={tool === item}
              onClick={handlePick}
            >
              <Icon size={14} aria-hidden />
            </ToolButton>
          )
        })}
      </ToolGroup>
      {tool === 'pose' && <JointControls />}
      {tool !== 'pose' && <SelectionTools />}
      <ToolGroup label="View">
        <ToolButton
          tone="switch"
          label="Camera view"
          shortcut="C"
          isActive={isShot}
          onClick={toggleView}
        >
          <Video size={14} aria-hidden />
        </ToolButton>
      </ToolGroup>
      <HistoryButtons />
    </div>
  )
}
