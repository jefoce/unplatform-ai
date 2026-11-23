'use client'

import { type DragEvent } from 'react'
import { isNil } from 'lodash-es'

import type { MaskColor, MaskSlot } from '@/core/tools/mask/masks'
import { cn } from '@/lib/cn'
import { RetryImage } from '@/ui/RetryImage'

const COLOR_CLASSES = {
  accent: 'ring-accent',
  info: 'ring-info',
  teal: 'ring-teal',
  violet: 'ring-violet',
  indigo: 'ring-indigo',
  amber: 'ring-amber',
  favorite: 'ring-favorite',
  danger: 'ring-danger',
} satisfies Record<MaskColor, string>

interface MaskReferenceTileProps {
  slot: MaskSlot
  regionIndex: number
  isActive: boolean
  linkedCount: number
  onSelect: (id: MaskColor) => void
  onLink: (regionIndex: number, refId: string) => void
}

function handleDragOver(event: DragEvent<HTMLButtonElement>): void {
  event.preventDefault()
}

/**
 * One quad reference tile for a mask region.
 */
export function MaskReferenceTile(props: MaskReferenceTileProps) {
  const { slot, regionIndex, isActive, linkedCount } = props

  const handleSelect = () => {
    props.onSelect(slot.id)
  }

  const handleDrop = (event: DragEvent<HTMLButtonElement>) => {
    event.preventDefault()
    const refId = event.dataTransfer.getData('text/plain')

    if (refId !== '') {
      props.onLink(regionIndex, refId)
    }
  }

  return (
    <button
      type="button"
      aria-label={`Region ${String(regionIndex)}`}
      aria-pressed={isActive}
      onClick={handleSelect}
      onDrop={handleDrop}
      onDragOver={handleDragOver}
      data-region-index={regionIndex}
      data-linked-count={linkedCount}
      className={cn(
        'relative flex h-16 min-w-0 items-center justify-center overflow-hidden rounded-lg bg-surface-2 ring-2 ring-inset',
        COLOR_CLASSES[slot.id],
        !isActive && 'opacity-80',
      )}
    >
      {!isNil(slot.ref) && (
        <RetryImage
          src={slot.ref}
          alt=""
          draggable={false}
          className="absolute inset-0 size-full object-cover"
        />
      )}

      <span className="absolute top-0.5 left-1 text-xxs font-semibold text-fg tabular-nums">
        {regionIndex}
      </span>

      <span className="pointer-events-none absolute right-0.5 bottom-0.5 flex items-center rounded-xs bg-black/60 px-0.5">
        <span className="text-xxs font-semibold tracking-wide text-accent">2x</span>
        <span className="ml-0.5 text-xxs font-semibold tracking-wide text-accent">MASK</span>
      </span>
    </button>
  )
}
