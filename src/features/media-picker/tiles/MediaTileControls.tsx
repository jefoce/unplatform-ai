'use client'

import { isNil } from 'lodash-es'
import { Maximize2, Trash2 } from 'lucide-react'
import type { MouseEvent } from 'react'

import { cn } from '@/lib/cn'

import { TILE_ICON_BUTTON_CLASSES } from './tile-classes'

interface MediaTileControlsProps {
  label: string
  selectLabel?: string
  isBlocked: boolean
  isSelected: boolean
  isMissing: boolean
  descriptionId?: string
  onSelect: () => void
  onPreview?: () => void
  onDelete?: () => void
}

function handleDeleteMouseDown(event: MouseEvent<HTMLButtonElement>): void {
  event.stopPropagation()
}

/** Selection, preview and delete controls for a media tile. */
export function MediaTileControls(props: MediaTileControlsProps) {
  const { label, selectLabel, isBlocked, isSelected, isMissing } = props

  const handlePreviewClick = (event: MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation()
    props.onPreview?.()
  }

  const handleDeleteClick = (event: MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation()
    props.onDelete?.()
  }

  return (
    <>
      <button
        type="button"
        onClick={props.onSelect}
        disabled={isBlocked}
        aria-label={selectLabel ?? label}
        aria-describedby={props.descriptionId}
        aria-pressed={isSelected}
        className={cn(
          'absolute inset-0 z-10 size-full rounded-control',
          isBlocked && 'cursor-not-allowed',
          !isBlocked && 'cursor-pointer',
        )}
      />

      {!isNil(props.onPreview) && !isMissing && (
        <button
          type="button"
          onClick={handlePreviewClick}
          aria-label={`Preview ${label}`}
          className="absolute top-1/2 left-1/2 z-20 flex size-10 -translate-1/2 items-center justify-center rounded-full glass-control text-fg opacity-0 transition-colors [--glass-control-tint:var(--glass-tint)] group-hover:opacity-100 hover:[--glass-control-tint:var(--color-hover-strong)] focus-visible:opacity-100 pointer-coarse:opacity-100"
        >
          <Maximize2 size={16} aria-hidden />
        </button>
      )}

      {!isNil(props.onDelete) && (
        <button
          type="button"
          onClick={handleDeleteClick}
          onMouseDown={handleDeleteMouseDown}
          aria-label="Delete upload"
          className={cn(
            TILE_ICON_BUTTON_CLASSES,
            'absolute top-1 right-1 z-30 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100',
          )}
        >
          <Trash2 size={14} aria-hidden />
        </button>
      )}
    </>
  )
}
