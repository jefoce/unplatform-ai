'use client'

import { type ReactNode, useId } from 'react'
import { isNil } from 'lodash-es'
import { DropdownMenu as DropdownMenuPrimitive } from 'radix-ui'

import { cn } from '@/lib/cn'
import { Tooltip } from '@/ui/Tooltip'

export const MENU_ITEM_CLASSES =
  'flex h-9 cursor-pointer items-center gap-2 whitespace-nowrap rounded-control px-2 text-sm font-medium leading-5 tracking-[0.00625rem] outline-none data-[highlighted]:bg-hover'

interface MoreMenuRowProps {
  children: ReactNode
  icon: ReactNode
  onSelect: () => void
  shortcut?: string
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
    shortcut,
    disabled: isDisabledProp,
    destructive: isDestructive = false,
    reason,
  } = props

  const reasonId = useId()

  const isDisabled = isDisabledProp === true

  const item = (
    <DropdownMenuPrimitive.Item
      disabled={isDisabled}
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
      {!isNil(shortcut) && (
        <span aria-hidden className="ml-auto pl-4 text-xs font-normal text-fg-3">
          {shortcut}
        </span>
      )}
    </DropdownMenuPrimitive.Item>
  )

  if (!isDisabled || isNil(reason)) {
    return item
  }

  return (
    <Tooltip content={reason}>
      <span tabIndex={0} aria-describedby={reasonId} className="block outline-none">
        <span id={reasonId} className="sr-only">
          {reason}
        </span>
        {item}
      </span>
    </Tooltip>
  )
}
