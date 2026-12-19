'use client'

import { DropdownMenu as DropdownMenuPrimitive } from 'radix-ui'

import { MoreButton } from './MoreButton'

interface MenuTriggerProps {
  className?: string
  isCompact?: boolean
}

/**
 * Radix trigger around the shared More button.
 */
export function MenuTrigger(props: MenuTriggerProps) {
  return (
    <DropdownMenuPrimitive.Trigger asChild>
      <MoreButton className={props.className} isCompact={props.isCompact} />
    </DropdownMenuPrimitive.Trigger>
  )
}
