'use client'

import { Check } from 'lucide-react'

import type { AspectChoice } from '@/core/presets/video/types'
import { aspectLabel } from '@/features/shared/aspect-label'
import { cn } from '@/lib/cn'
import { PopoverClose } from '@/ui/Popover'
import { RatioIcon } from '@/ui/RatioIcon'

interface AspectRowProps<T extends AspectChoice> {
  option: T
  isSelected: boolean
  isAllowed: boolean
  onSelect: (option: T) => void
}

/** One aspect in the list, shared by video settings and 3D scenes. */
export function AspectRow<T extends AspectChoice>(props: AspectRowProps<T>) {
  const { option, isSelected, isAllowed } = props

  const handleSelect = (): void => {
    props.onSelect(option)
  }

  return (
    <PopoverClose asChild>
      <button
        type="button"
        disabled={!isAllowed}
        onClick={handleSelect}
        className={cn(
          'flex min-h-9 w-full items-center gap-2 rounded-control p-2 text-sm font-medium',
          !isAllowed && 'cursor-not-allowed opacity-40',
          isSelected && 'text-accent',
          !isSelected && 'text-fg',
          isAllowed && !isSelected && 'hover:bg-hover',
        )}
      >
        <RatioIcon ratio={option} />
        {aspectLabel(option)}
        {isSelected && <Check size={14} className="ml-auto" />}
      </button>
    </PopoverClose>
  )
}
