'use client'

import { Circle, Eraser, Hand, Paintbrush, Scan, Square } from 'lucide-react'

import { Button } from '@/ui/Button'
import { Tooltip } from '@/ui/Tooltip'

import type { MaskEditorState } from './mask-editor-state'
import type { MaskEditTool } from './mask-editor-types'
import { MaskSegmentButton } from './mask-segment-button'

interface MaskToolButtonsProps {
  editor: MaskEditorState
}

interface ToolButtonEntry {
  tool: MaskEditTool
  label: string
  key: string
  icon: typeof Scan
}

const TOOL_BUTTONS = [
  { tool: 'segment', label: 'Segment', key: 'S', icon: Scan },
  { tool: 'brush', label: 'Brush', key: 'B', icon: Paintbrush },
  { tool: 'circle', label: 'Circle', key: 'O', icon: Circle },
  { tool: 'rectangle', label: 'Rectangle', key: 'R', icon: Square },
  { tool: 'erase', label: 'Erase', key: 'E', icon: Eraser },
  { tool: 'hand', label: 'Hand', key: 'H', icon: Hand },
] as const satisfies readonly ToolButtonEntry[]

export function MaskToolButtons(props: MaskToolButtonsProps) {
  const { editor } = props
  const isMaskMode = editor.mode === 'mask'

  const entries = TOOL_BUTTONS.filter((entry) => {
    if (!editor.toolAccess.isToolAllowed(entry.tool)) {
      return false
    }

    return isMaskMode || entry.tool !== 'segment'
  })

  return (
    <div className="flex items-center gap-1">
      {entries.map((entry) => {
        if (entry.tool === 'segment') {
          return <MaskSegmentButton key={entry.tool} editor={editor} />
        }

        const Icon = entry.icon
        const variant = entry.tool === editor.tool ? 'primary' : 'ghost'

        const handleSelect = () => {
          editor.onToolChange(entry.tool)
        }

        return (
          <Tooltip key={entry.tool} content={`${entry.label} (${entry.key})`}>
            <Button
              size="icon"
              variant={variant}
              data-demo-tool={entry.tool}
              aria-label={entry.label}
              aria-pressed={entry.tool === editor.tool}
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
