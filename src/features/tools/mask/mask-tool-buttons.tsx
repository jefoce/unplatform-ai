'use client'

import { Circle, Eraser, Hand, Paintbrush, Scan, Square } from 'lucide-react'

import { Button } from '@/ui/Button'
import { Tooltip } from '@/ui/Tooltip'

import type { MaskEditTool } from './mask-editor-types'

interface MaskToolButtonsProps {
  tool: MaskEditTool
  isMaskMode: boolean
  onToolChange: (tool: MaskEditTool) => void
}

interface ToolButtonEntry {
  tool: MaskEditTool
  label: string
  key: string
  icon: typeof Scan
}

const TOOL_BUTTONS = [
  { tool: 'brush', label: 'Brush', key: 'B', icon: Paintbrush },
  { tool: 'circle', label: 'Circle', key: 'O', icon: Circle },
  { tool: 'rectangle', label: 'Rectangle', key: 'R', icon: Square },
  { tool: 'erase', label: 'Erase', key: 'E', icon: Eraser },
  { tool: 'hand', label: 'Hand', key: 'H', icon: Hand },
  { tool: 'segment', label: 'Segment', key: 'S', icon: Scan },
] as const satisfies readonly ToolButtonEntry[]

export function MaskToolButtons(props: MaskToolButtonsProps) {
  const { tool, isMaskMode } = props

  const entries = TOOL_BUTTONS.filter((entry) => {
    return isMaskMode || entry.tool !== 'segment'
  })

  return (
    <div className="flex items-center gap-1">
      {entries.map((entry) => {
        const Icon = entry.icon
        const variant = entry.tool === tool ? 'primary' : 'ghost'

        const handleSelect = () => {
          props.onToolChange(entry.tool)
        }

        return (
          <Tooltip key={entry.tool} content={`${entry.label} (${entry.key})`}>
            <Button
              size="sm"
              variant={variant}
              aria-label={entry.label}
              aria-pressed={entry.tool === tool}
              onClick={handleSelect}
            >
              <Icon size={14} aria-hidden />
            </Button>
          </Tooltip>
        )
      })}
    </div>
  )
}
