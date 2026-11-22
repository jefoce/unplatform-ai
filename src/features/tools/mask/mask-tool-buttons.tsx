'use client'

import { Eraser, Hand, Paintbrush, Scan } from 'lucide-react'

import { Button } from '@/ui/Button'

import type { MaskEditTool } from './mask-editor-types'

interface MaskToolButtonsProps {
  tool: MaskEditTool
  onToolChange: (tool: MaskEditTool) => void
}

interface ToolButtonEntry {
  tool: MaskEditTool
  label: string
  icon: typeof Scan
}

const TOOL_BUTTONS = [
  { tool: 'segment', label: 'Segment', icon: Scan },
  { tool: 'brush', label: 'Brush', icon: Paintbrush },
  { tool: 'erase', label: 'Erase', icon: Eraser },
  { tool: 'hand', label: 'Hand', icon: Hand },
] as const satisfies readonly ToolButtonEntry[]

export function MaskToolButtons(props: MaskToolButtonsProps) {
  const { tool } = props

  return (
    <div className="flex items-center gap-1">
      {TOOL_BUTTONS.map((entry) => {
        const Icon = entry.icon
        const variant = entry.tool === tool ? 'primary' : 'ghost'

        const handleSelect = () => {
          props.onToolChange(entry.tool)
        }

        return (
          <Button
            key={entry.tool}
            size="sm"
            variant={variant}
            aria-pressed={entry.tool === tool}
            onClick={handleSelect}
          >
            <Icon size={14} aria-hidden />
            {entry.label}
          </Button>
        )
      })}
    </div>
  )
}
