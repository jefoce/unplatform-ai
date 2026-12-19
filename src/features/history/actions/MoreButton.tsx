'use client'

import { forwardRef } from 'react'
import { MoreHorizontal } from 'lucide-react'

import { cn } from '@/lib/cn'

import {
  COMPACT_ROUND_BUTTON_CLASSES,
  COMPACT_ROUND_BUTTON_ICON_SIZE,
  ROUND_BUTTON_CLASSES,
  ROUND_BUTTON_ICON_SIZE,
} from './card-action-styles'

interface MoreButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  isCompact?: boolean
}

/**
 * Glass round "More actions" trigger shared by cards, the details panel and the viewer.
 */
export const MoreButton = forwardRef<HTMLButtonElement, MoreButtonProps>(
  function MoreButton(props, ref) {
    const { isCompact = false, className, ...rest } = props
    const iconSize = isCompact ? COMPACT_ROUND_BUTTON_ICON_SIZE : ROUND_BUTTON_ICON_SIZE
    const buttonClass = isCompact ? COMPACT_ROUND_BUTTON_CLASSES : ROUND_BUTTON_CLASSES

    return (
      <button
        ref={ref}
        type="button"
        aria-label="More actions"
        data-card-menu
        className={cn(buttonClass, className)}
        {...rest}
      >
        <MoreHorizontal size={iconSize} aria-hidden />
      </button>
    )
  },
)
