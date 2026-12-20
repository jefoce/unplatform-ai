'use client'

import { type KeyboardEvent, type MouseEvent, useRef } from 'react'
import { Check } from 'lucide-react'

import { cn } from '@/lib/cn'
import { usePixelSnap } from '@/lib/use-pixel-snap'

import { useSelectionItem } from './use-selection-item'

interface SelectionCheckboxProps {
  id: string
  label: string
  className?: string
  isCompact?: boolean
}

function handleStopPropagation(event: MouseEvent<HTMLSpanElement>): void {
  event.stopPropagation()
}

/** Inline checkbox for a card's media area. */
export function SelectionCheckbox(props: SelectionCheckboxProps) {
  const { id, label, className, isCompact = false } = props
  const checkboxRef = useRef<HTMLSpanElement>(null)
  const sizeClass = isCompact ? 'size-4' : 'size-5'
  const checkSize = isCompact ? 10 : 12

  const {
    selected: isSelected,
    selecting: isSelecting,
    selectable: canSelect,
    select,
  } = useSelectionItem(id)

  usePixelSnap(checkboxRef, canSelect)

  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation()
    select(event.shiftKey)
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key !== ' ') {
      return
    }

    event.preventDefault()
    select(event.shiftKey)
  }

  if (!canSelect) {
    return null
  }

  return (
    <span
      ref={checkboxRef}
      onMouseDown={handleStopPropagation}
      className={cn(
        'absolute top-3 left-3 z-30 transition-opacity will-change-transform',
        isSelecting && 'opacity-100',
        !isSelecting &&
          'pointer-events-none opacity-0 group-hover/card:pointer-events-auto group-hover/card:opacity-100 group-has-[:focus-visible]/card:pointer-events-auto group-has-[:focus-visible]/card:opacity-100 has-focus-visible:pointer-events-auto has-focus-visible:opacity-100 pointer-coarse:pointer-events-auto pointer-coarse:opacity-100',
        className,
      )}
    >
      <button
        type="button"
        role="checkbox"
        aria-checked={isSelected}
        aria-label={label}
        onClick={handleClick}
        onKeyDown={handleKeyDown}
        className={cn(
          'flex items-center justify-center rounded-full transition-colors',
          sizeClass,
          isSelected && 'border-[1.5px] border-fg bg-fg text-page',
          !isSelected && 'border-[1.5px] border-fg/90 bg-scrim/20 hover:bg-scrim/40',
        )}
      >
        {isSelected && <Check size={checkSize} strokeWidth={3} aria-hidden />}
      </button>
    </span>
  )
}
