'use client'

import { Eraser, Paintbrush, Scan } from 'lucide-react'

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
] as const satisfies readonly ToolButtonEntry[]

export function MaskToolButtons(props: MaskToolButtonsProps) {
  const { tool } = props

  return (
    <div className="flex items-center gap-1">
      {TOOL_BUTTONS.map((entry) => {
        const Icon = entry.icon
        const isSegment = entry.tool === 'segment'
        const variant = entry.tool === tool ? 'primary' : 'ghost'
        const title = isSegment ? 'Segment needs point prompts from the next update' : undefined
        const label = isSegment ? 'Segment (soon)' : entry.label

        const handleSelect = () => {
          props.onToolChange(entry.tool)
        }

        return (
          <Button
            key={entry.tool}
            size="sm"
            variant={variant}
            aria-pressed={entry.tool === tool}
            disabled={isSegment}
            title={title}
            onClick={handleSelect}
          >
            <Icon size={14} aria-hidden />
            {label}
          </Button>
        )
      })}
    </div>
  )
}
