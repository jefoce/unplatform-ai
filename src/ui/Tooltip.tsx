'use client'

import { Tooltip as TooltipPrimitive } from 'radix-ui'
import type { ReactNode } from 'react'

import { cn } from '@/lib/cn'

interface TooltipProps {
  content: ReactNode
  children: ReactNode
  side?: 'top' | 'bottom' | 'left' | 'right'
  canAvoidCollisions?: boolean
  disabled?: boolean
  className?: string
}

/**
 * Single tooltip with its own provider. Falsy content renders children only.
 */
export function Tooltip(props: TooltipProps) {
  const {
    content,
    children,
    side = 'top',
    canAvoidCollisions = true,
    disabled: isDisabled,
    className,
  } = props

  if (isDisabled === true) {
    return <>{children}</>
  }

  return (
    <TooltipPrimitive.Provider delayDuration={200}>
      <TooltipPrimitive.Root>
        <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
        {Boolean(content) && (
          <TooltipPrimitive.Portal>
            <TooltipPrimitive.Content
              side={side}
              sideOffset={6}
              avoidCollisions={canAvoidCollisions}
              className={cn(
                'z-50 max-w-70 rounded-chip glass px-2 py-1 text-xs/4 font-medium text-fg shadow-tooltip glass-menu',
                className,
              )}
            >
              {content}
            </TooltipPrimitive.Content>
          </TooltipPrimitive.Portal>
        )}
      </TooltipPrimitive.Root>
    </TooltipPrimitive.Provider>
  )
}
