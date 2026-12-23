'use client'

import type { ReactNode } from 'react'

import { cn } from '@/lib/cn'
import { CHIP_TEXT_CLASSES } from '@/ui/Chip'
import { CONTROL_HEIGHT_CLASSES } from '@/ui/control-size'
import { PopoverTrigger } from '@/ui/Popover'
import { Tooltip } from '@/ui/Tooltip'

interface SettingsTriggerProps {
  ariaLabel?: string
  title?: string
  tooltip?: string
  className?: string
  children: ReactNode
}

/**
 * Equal-width button that opens one settings popover.
 * It takes a share of the row and truncates a long label inside.
 */
export function SettingsTrigger(props: SettingsTriggerProps) {
  return (
    <Tooltip content={props.tooltip}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={props.ariaLabel}
          title={props.title}
          className={cn(
            'flex min-w-0 flex-1 items-center gap-1 truncate rounded-control glass-control px-3 text-fg hover:bg-hover-strong',
            CONTROL_HEIGHT_CLASSES.md,
            CHIP_TEXT_CLASSES,
            props.className,
          )}
        >
          {props.children}
        </button>
      </PopoverTrigger>
    </Tooltip>
  )
}
