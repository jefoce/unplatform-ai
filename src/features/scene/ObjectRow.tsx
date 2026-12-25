'use client'

import { type MouseEvent, useEffect, useRef } from 'react'
import { isNil } from 'lodash-es'
import { Eye, EyeOff, Trash2 } from 'lucide-react'

import { isAnimated } from '@/core/scene/scene-edits'
import { OBJECT_COLORS, type SceneObject } from '@/core/scene/scene-object'
import { cn } from '@/lib/cn'

import { deleteObject, selectObject, toggleHidden, toggleSelected } from './selection-actions'

const ROW_BUTTON_CLASSES =
  'flex size-7 shrink-0 items-center justify-center rounded-chip text-fg-3 transition hover:bg-hover-strong hover:text-fg focus-visible:bg-hover-strong'

interface ObjectRowProps {
  object: SceneObject
  title: string
  isSelected: boolean
}

export function ObjectRow(props: ObjectRowProps) {
  const { object, title, isSelected } = props
  const { id, color, isHidden = false } = object
  const rowRef = useRef<HTMLDivElement>(null)
  const EyeIcon = isHidden ? EyeOff : Eye
  const eyeLabel = isHidden ? `Show ${title}` : `Hide ${title}`

  // Something picked in the picture shows up in the list. Only the list scrolls,
  // so the picture stays in place in a narrow window.
  useEffect(() => {
    const row = rowRef.current
    const list = row?.parentElement

    if (!isSelected || isNil(row) || isNil(list)) {
      return
    }

    const above = list.getBoundingClientRect().top - row.getBoundingClientRect().top
    const below = row.getBoundingClientRect().bottom - list.getBoundingClientRect().bottom

    list.scrollTop += Math.max(0, below) - Math.max(0, above)
  }, [isSelected])

  const handleSelect = (event: MouseEvent) => {
    if (event.shiftKey || event.metaKey || event.ctrlKey) {
      toggleSelected(id)
    } else {
      selectObject(id)
    }
  }

  const handleHide = () => {
    toggleHidden(id)
  }

  const handleDelete = () => {
    deleteObject(id)
  }

  return (
    <div
      ref={rowRef}
      data-selected={isSelected}
      className={cn(
        'flex h-9 shrink-0 items-center rounded-chip pr-1 transition hover:bg-hover',
        isSelected && 'bg-hover-strong hover:bg-hover-strong',
      )}
    >
      <button
        type="button"
        aria-pressed={isSelected}
        onClick={handleSelect}
        className="flex h-full min-w-0 flex-1 items-center gap-2 px-2 text-left"
      >
        <span
          aria-hidden
          className="size-5 shrink-0 rounded-chip border border-line"
          style={{ backgroundColor: OBJECT_COLORS[color] }}
        />
        <span className={cn('min-w-0 flex-1 truncate text-xs text-fg-2', isHidden && 'opacity-50')}>
          {title}
        </span>
        {isAnimated(object) && <span className="text-xxs text-fg-3">Moves</span>}
      </button>
      <button
        type="button"
        aria-label={eyeLabel}
        aria-pressed={isHidden}
        onClick={handleHide}
        className={ROW_BUTTON_CLASSES}
      >
        <EyeIcon size={14} aria-hidden />
      </button>
      <button
        type="button"
        aria-label={`Delete ${title}`}
        onClick={handleDelete}
        className={ROW_BUTTON_CLASSES}
      >
        <Trash2 size={14} aria-hidden />
      </button>
    </div>
  )
}
