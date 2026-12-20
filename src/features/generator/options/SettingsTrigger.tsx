'use client'

import type { ReactNode } from 'react'

import { cn } from '@/lib/cn'
import { CHIP_TEXT_CLASSES } from '@/ui/Chip'
import { CONTROL_HEIGHT_CLASSES } from '@/ui/control-size'
import { PopoverTrigger } from '@/ui/Popover'

interface SettingsTriggerProps {
  ariaLabel?: string
  title?: string
  isBar?: boolean
  children: ReactNode
}

/**
 * Equal-width button that opens one settings popover.
 * It takes a share of the row and truncates a long label inside.
 */
export function SettingsTrigger(props: SettingsTriggerProps) {
  const baseClasses = props.isBar
    ? 'flex min-w-0 flex-1 items-center gap-1 truncate rounded-control glass-control px-2.5 text-fg hover:bg-hover-strong h-8'
    : 'flex min-w-0 flex-1 items-center gap-1 truncate rounded-control glass-control px-3 text-fg hover:bg-hover-strong'

  return (
    <PopoverTrigger asChild>
      <button
        type="button"
        aria-label={props.ariaLabel}
        title={props.title}
        className={cn(
          baseClasses,
          props.isBar ? undefined : CONTROL_HEIGHT_CLASSES.md,
          CHIP_TEXT_CLASSES,
        )}
      >
        {props.children}
      </button>
    </PopoverTrigger>
  )
}
