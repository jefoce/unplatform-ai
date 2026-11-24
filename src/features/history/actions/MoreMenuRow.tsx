import { isNil } from 'lodash-es'
import { DropdownMenu as DropdownMenuPrimitive } from 'radix-ui'
import type { ReactNode } from 'react'

import { cn } from '@/lib/cn'

export const MENU_ITEM_CLASSES =
  'flex h-9 cursor-pointer select-none items-center gap-2 whitespace-nowrap rounded-lg px-2 text-sm font-medium leading-5 tracking-[0.00625rem] outline-none data-[highlighted]:bg-hover'

interface MoreMenuRowProps {
  children: ReactNode
  icon: ReactNode
  onSelect: () => void
  disabled?: boolean
  destructive?: boolean
  reason?: string | null
}

/**
 * One item in the record actions menu.
 */
export function MoreMenuRow(props: MoreMenuRowProps) {
  const {
    children,
    icon,
    disabled: isDisabledProp,
    destructive: isDestructive = false,
    reason,
  } = props

  const isDisabled = isDisabledProp === true
  let title: string | undefined

  if (isDisabled && !isNil(reason)) {
    title = reason
  }

  return (
    <DropdownMenuPrimitive.Item
      disabled={isDisabled}
      title={title}
      onSelect={props.onSelect}
      className={cn(
        MENU_ITEM_CLASSES,
        'data-disabled:cursor-default data-disabled:opacity-40',
        isDestructive && 'text-danger data-[highlighted]:bg-danger/10',
        !isDestructive && 'text-fg',
      )}
    >
      <span
        className={cn(
          'flex shrink-0 items-center',
          isDestructive && 'text-danger',
          !isDestructive && 'text-fg-2',
        )}
      >
        {icon}
      </span>
      {children}
    </DropdownMenuPrimitive.Item>
  )
}
