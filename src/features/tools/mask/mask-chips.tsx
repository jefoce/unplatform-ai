'use client'

import { Plus, Trash2 } from 'lucide-react'

import type { MaskColor, MaskSlot } from '@/core/tools/mask/masks'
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
  accent: 'bg-accent',
  info: 'bg-info',
  teal: 'bg-teal',
  violet: 'bg-violet',
  indigo: 'bg-indigo',
  amber: 'bg-amber',
  favorite: 'bg-favorite',
  danger: 'bg-danger',
} satisfies Record<MaskColor, string>

export function MaskChips(props: MaskChipsProps) {
  const activeId = useMaskSetStore((state) => {
    return state.activeId
  })

  return (
    <div data-mask-chips className="flex items-center gap-1.5">
      {props.slots.map((slot, index) => {
        const isActive = slot.id === activeId
        const borderClass = isActive ? 'border-fg' : 'border-line-strong'

        const handleSelect = () => {
          props.onSelect(slot.id)
        }

        return (
          <Button
            key={slot.id}
            size="sm"
            variant="ghost"
            aria-label={`Mask ${index + 1}`}
            aria-pressed={isActive}
            onClick={handleSelect}
            className={cn('size-7 rounded-full border p-0', borderClass)}
          >
            <span className={cn('size-4 rounded-full', COLOR_CLASSES[slot.id])} aria-hidden />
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
