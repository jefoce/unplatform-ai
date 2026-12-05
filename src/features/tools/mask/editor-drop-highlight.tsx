'use client'

import { cn } from '@/lib/cn'

interface EditorDropHighlightProps {
  isActive: boolean
  isOver: boolean
}

/**
 * Dashed accent frame that marks a valid editor drop target.
 */
export function EditorDropHighlight(props: EditorDropHighlightProps) {
  const { isActive, isOver } = props

  if (!isActive) {
    return null
  }

  const fill = isOver ? 'bg-accent/[0.16]' : 'bg-accent/[0.08]'

  return (
    <div
      data-editor-drop-highlight
      aria-hidden
      className={cn(
        'pointer-events-none absolute inset-0 z-10 animate-[editor-drop-fade_120ms_ease-out] rounded-[inherit]',
        fill,
      )}
      style={{ outline: '2px dashed var(--color-accent)', outlineOffset: '-4px' }}
    />
  )
}
