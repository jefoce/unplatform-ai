'use client'

import { MoreHorizontal } from 'lucide-react'
import { DropdownMenu as DropdownMenuPrimitive } from 'radix-ui'

interface MenuTriggerProps {
  className?: string
  iconSize?: number
}

/**
 * Round "More actions" button shared by the record and image menus.
 */
export function MenuTrigger(props: MenuTriggerProps) {
  const { iconSize = 16 } = props

  return (
    <DropdownMenuPrimitive.Trigger asChild>
      <button type="button" aria-label="More actions" data-card-menu className={props.className}>
        <MoreHorizontal size={iconSize} aria-hidden />
      </button>
    </DropdownMenuPrimitive.Trigger>
  )
}
