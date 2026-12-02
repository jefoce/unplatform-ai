'use client'

import { forwardRef } from 'react'

import { cn } from '@/lib/cn'

import { CONTROL_SQUARE_CLASSES, type ControlSize } from './control-size'

type IconButtonVariant = 'ghost' | 'soft'

interface IconButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  label: string
  variant?: IconButtonVariant
  size?: ControlSize
}

const VARIANTS = {
  ghost: 'text-fg-2 hover:bg-hover hover:text-fg focus-visible:bg-hover-strong',
  soft: 'glass-control text-fg hover:bg-hover-strong',
} satisfies Record<IconButtonVariant, string>

/**
 * Square icon-only button sized by the control tokens.
 */
export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(
  function IconButton(props, ref) {
    const {
      label,
      variant = 'ghost',
      size = 'md',
      className,
      children,
      type = 'button',
      ...rest
    } = props

    return (
      <button
        ref={ref}
        type={type}
        {...rest}
        aria-label={label}
        className={cn(
          'inline-flex shrink-0 items-center justify-center rounded-control transition disabled:pointer-events-none disabled:opacity-40',
          VARIANTS[variant],
          CONTROL_SQUARE_CLASSES[size],
          className,
        )}
      >
        {children}
      </button>
    )
  },
)
