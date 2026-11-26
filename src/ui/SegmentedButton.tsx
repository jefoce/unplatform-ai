'use client'

import { forwardRef } from 'react'

import { cn } from '@/lib/cn'

import { ACCENT_BUTTON_CLASSES } from './accent-button'
import { CONTROL_SQUARE_CLASSES, type ControlSize } from './control-size'
import { SEGMENTED_ITEM_CLASSES } from './segmented-control'

interface SegmentedButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  label: string
  isSelected: boolean
  size?: ControlSize
}

/**
 * Square item of a segmented control. Selection changes color and fill only,
 * so the box keeps its size before and after it is picked.
 */
export const SegmentedButton = forwardRef<HTMLButtonElement, SegmentedButtonProps>(
  function SegmentedButton(props, ref) {
    const { label, isSelected, size = 'md', className, children, type = 'button', ...rest } = props

    const stateClasses = isSelected
      ? ACCENT_BUTTON_CLASSES
      : 'bg-transparent text-fg-2 hover:bg-hover hover:text-fg'

    return (
      <button
        ref={ref}
        type={type}
        {...rest}
        aria-label={label}
        aria-pressed={isSelected}
        className={cn(
          SEGMENTED_ITEM_CLASSES,
          'shrink-0 select-none',
          CONTROL_SQUARE_CLASSES[size],
          stateClasses,
          className,
        )}
      >
        {children}
      </button>
    )
  },
)
