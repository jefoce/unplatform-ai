'use client'

import { forwardRef } from 'react'
import { MoreHorizontal } from 'lucide-react'

import { cn } from '@/lib/cn'

import { CARD_ACTION_ICON_CLASSES, ROUND_BUTTON_CLASSES } from './card-action-styles'

const MORE_BUTTON_CLASSES =
  'inline-flex size-9 items-center justify-center rounded-full glass-control [--glass-control-tint:var(--glass-tint)] text-fg transition-colors hover:[--glass-control-tint:var(--color-hover-strong)]'

interface MoreButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  isCompact?: boolean
  iconSize?: number
}

/**
 * Glass round "More actions" trigger shared by cards, the details panel and the viewer.
 */
export const MoreButton = forwardRef<HTMLButtonElement, MoreButtonProps>(
  function MoreButton(props, ref) {
    const { isCompact = false, iconSize, className, ...rest } = props
    const compactSize = isCompact ? 14 : 16
    const size = iconSize ?? compactSize
    const buttonClass = isCompact ? ROUND_BUTTON_CLASSES : MORE_BUTTON_CLASSES

    return (
      <button
        ref={ref}
        type="button"
        aria-label="More actions"
        data-card-menu
        className={cn(buttonClass, className)}
        {...rest}
      >
        <MoreHorizontal
          size={size}
          className={cn(isCompact && CARD_ACTION_ICON_CLASSES)}
          aria-hidden
        />
      </button>
    )
  },
)
