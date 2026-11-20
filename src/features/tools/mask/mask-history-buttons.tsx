'use client'

import { Redo2, Undo2 } from 'lucide-react'

import { Button } from '@/ui/Button'
import { Tooltip } from '@/ui/Tooltip'

interface MaskHistoryButtonsProps {
  canUndo: boolean
  canRedo: boolean
  onUndo: () => void
  onRedo: () => void
}

export function MaskHistoryButtons(props: MaskHistoryButtonsProps) {
  return (
    <div className="ml-auto flex items-center gap-1">
      <Tooltip content="Undo">
        <Button
          size="sm"
          variant="ghost"
          aria-label="Undo"
          disabled={!props.canUndo}
          onClick={props.onUndo}
        >
          <Undo2 size={14} aria-hidden />
        </Button>
      </Tooltip>
      <Tooltip content="Redo">
        <Button
          size="sm"
          variant="ghost"
          aria-label="Redo"
          disabled={!props.canRedo}
          onClick={props.onRedo}
        >
          <Redo2 size={14} aria-hidden />
        </Button>
      </Tooltip>
    </div>
  )
}
