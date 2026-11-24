'use client'

import { cn } from '@/lib/cn'

interface MaskAreaBadgeProps {
  number: number
  isSelected?: boolean
  className?: string
}

/**
 * Numbered badge for an area, matching the picker order badge.
 */
export function MaskAreaBadge(props: MaskAreaBadgeProps) {
  return (
    <span
      data-mask-area-number
      className={cn(
        'pointer-events-none flex size-5 items-center justify-center rounded-full bg-accent text-xxs font-semibold text-on-accent',
        props.isSelected === true && 'ring-2 ring-fg/80',
        props.className,
      )}
    >
      {props.number}
    </span>
  )
}
