'use client'

import { type DragEvent, useEffect } from 'react'
import { Plus, Trash2 } from 'lucide-react'

import { type MaskColor, type MaskSlot } from '@/core/tools/mask/masks'
import { syncMaskRegionCount, useMaskRegionsStore } from '@/features/shared/mask-regions-store'
import { cn } from '@/lib/cn'
import { Button } from '@/ui/Button'

import { useMaskSetStore } from './use-mask-set-store'

interface MaskChipsProps {
  slots: MaskSlot[]
  canAdd: boolean
  canDelete: boolean
  onAdd: () => void
  onSelect: (id: MaskColor) => void
  onDelete: () => void
}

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

function handleDragOver(event: DragEvent<HTMLButtonElement>): void {
  event.preventDefault()
}

export function MaskChips(props: MaskChipsProps) {
  const activeId = useMaskSetStore((state) => {
    return state.activeId
  })

  const regions = useMaskRegionsStore((state) => {
    return state.regions
  })

  const link = useMaskRegionsStore((state) => {
    return state.link
  })

  const slotCount = props.slots.length

  useEffect(() => {
    syncMaskRegionCount(slotCount)
  }, [slotCount])

  return (
    <div data-mask-chips className="flex items-center gap-1.5">
      {props.slots.map((slot, index) => {
        const isActive = slot.id === activeId
        const borderClass = isActive ? 'border-fg' : 'border-line-strong'

        const regionIndex = index + 1

        const region = regions.find((entry) => {
          return entry.index === regionIndex
        })

        const handleSelect = () => {
          props.onSelect(slot.id)
        }

        const handleDrop = (event: DragEvent<HTMLButtonElement>) => {
          event.preventDefault()
          const refId = event.dataTransfer.getData('text/plain')

          if (refId !== '') {
            link(regionIndex, refId)
          }
        }

        return (
          <Button
            key={slot.id}
            size="sm"
            variant="ghost"
            aria-label={`Region ${regionIndex}`}
            aria-pressed={isActive}
            onClick={handleSelect}
            onDrop={handleDrop}
            onDragOver={handleDragOver}
            data-region-index={regionIndex}
            data-linked-count={region?.refIds.length ?? 0}
            className={cn(
              'size-7 rounded-full border p-0 text-xs font-semibold ring-2 ring-inset',
              borderClass,
              COLOR_CLASSES[slot.id],
            )}
          >
            {regionIndex}
          </Button>
        )
      })}

      <Button
        size="sm"
        variant="ghost"
        aria-label="Add mask"
        disabled={!props.canAdd}
        onClick={props.onAdd}
        className="size-7 rounded-full p-0"
      >
        <Plus size={14} aria-hidden />
      </Button>

      <Button
        size="sm"
        variant="ghost"
        aria-label="Delete mask"
        disabled={!props.canDelete}
        onClick={props.onDelete}
        className="size-7 rounded-full p-0"
      >
        <Trash2 size={14} aria-hidden />
      </Button>
    </div>
  )
}
