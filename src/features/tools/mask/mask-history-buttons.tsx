'use client'

import { Redo2, Undo2 } from 'lucide-react'

import { Button } from '@/ui/Button'
import { Tooltip } from '@/ui/Tooltip'

import { MASK_CONTROL_CLASSES } from './mask-control'
import type { MaskEditorState } from './mask-editor-state'

interface MaskHistoryButtonsProps {
  editor: MaskEditorState
}

export function MaskHistoryButtons(props: MaskHistoryButtonsProps) {
  const { editor } = props

  return (
    <div className="ml-auto flex items-center gap-1">
      <Tooltip content="Undo">
        <Button
          size="sm"
          variant="ghost"
          className={MASK_CONTROL_CLASSES}
          aria-label="Undo"
          disabled={!editor.canUndo}
          onClick={editor.onUndo}
        >
          <Undo2 size={14} aria-hidden />
        </Button>
      </Tooltip>
      <Tooltip content="Redo">
        <Button
          size="sm"
          variant="ghost"
          className={MASK_CONTROL_CLASSES}
          aria-label="Redo"
          disabled={!editor.canRedo}
          onClick={editor.onRedo}
        >
          <Redo2 size={14} aria-hidden />
        </Button>
      </Tooltip>
    </div>
  )
}
