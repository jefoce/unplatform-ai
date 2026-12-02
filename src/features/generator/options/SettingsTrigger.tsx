'use client'

import type { ReactNode } from 'react'

import { cn } from '@/lib/cn'
import { CHIP_TEXT_CLASSES } from '@/ui/Chip'
import { CONTROL_HEIGHT_CLASSES } from '@/ui/control-size'
import { PopoverTrigger } from '@/ui/Popover'

interface SettingsTriggerProps {
  ariaLabel?: string
  children: ReactNode
}

/**
 * Button that fits its label and opens one settings popover.
 * The row places it so a short row stays right aligned.
 */
export function SettingsTrigger(props: SettingsTriggerProps) {
  return (
    <PopoverTrigger asChild>
      <button
        type="button"
        aria-label={props.ariaLabel}
        className={cn(
          'inline-flex shrink-0 items-center gap-1 rounded-control glass-control px-3 whitespace-nowrap text-fg hover:bg-hover-strong',
          CONTROL_HEIGHT_CLASSES.md,
          CHIP_TEXT_CLASSES,
        )}
      >
        {props.children}
      </button>
    </PopoverTrigger>
  )
}
