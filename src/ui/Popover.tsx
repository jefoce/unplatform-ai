'use client'

import { forwardRef } from 'react'
import { isFunction, isNil } from 'lodash-es'
import { Popover as PopoverPrimitive } from 'radix-ui'

import { cn } from '@/lib/cn'

import { MENU_SURFACE_CLASSES } from './menu-surface'
import { usePointerCloseFocus } from './use-pointer-close-focus'

export const Popover = PopoverPrimitive.Root
export const PopoverAnchor = PopoverPrimitive.Anchor
export const PopoverClose = PopoverPrimitive.Close
export const PopoverTrigger = PopoverPrimitive.Trigger

/** Floating panel anchored to a trigger. */
export const PopoverContent = forwardRef<
  React.ComponentRef<typeof PopoverPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof PopoverPrimitive.Content>
>(function PopoverContent(props, ref) {
  const { className, sideOffset = 8, align = 'center', collisionPadding = 8, ...rest } = props

  const {
    handleOpenAutoFocus: handlePointerOpenFocus,
    handlePointerDown,
    handleKeyDown,
    handleCloseAutoFocus,
  } = usePointerCloseFocus()

  const handleContentKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    handleKeyDown(event)
    props.onKeyDown?.(event)
  }

  const handleOpenAutoFocus = (event: Event): void => {
    handlePointerOpenFocus()

    const content = event.currentTarget

    if (content instanceof HTMLElement) {
      const selected = content.querySelector('[data-selected="true"]')

      if (!isNil(selected)) {
        requestAnimationFrame(() => {
          if (isFunction(selected.scrollIntoView)) {
            selected.scrollIntoView({ block: 'nearest' })
          }
        })
      }
    }

    props.onOpenAutoFocus?.(event)
  }

  return (
    <PopoverPrimitive.Portal>
      <PopoverPrimitive.Content
        ref={ref}
        sideOffset={sideOffset}
        align={align}
        collisionPadding={collisionPadding}
        data-glass-refract
        onPointerDown={handlePointerDown}
        onPointerDownOutside={handlePointerDown}
        onCloseAutoFocus={handleCloseAutoFocus}
        {...rest}
        onKeyDown={handleContentKeyDown}
        onOpenAutoFocus={handleOpenAutoFocus}
        className={cn(
          'z-50 max-w-100 min-w-40 rounded-popover border-0 p-2 text-fg shadow-float outline-none',
          MENU_SURFACE_CLASSES,
          className,
        )}
      />
    </PopoverPrimitive.Portal>
  )
})
