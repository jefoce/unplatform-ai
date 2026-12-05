'use client'

import { forwardRef } from 'react'

import { cn } from '@/lib/cn'

import { ACCENT_BUTTON_CLASSES } from './accent-button'
import { CONTROL_HEIGHT_CLASSES, CONTROL_SQUARE_CLASSES, type ControlSize } from './control-size'
import { Spinner } from './Spinner'

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'outline' | 'soft' | 'danger'

/**
 * `footer` and `icon` are legacy aliases that resolve to `md`.
 */
type ButtonSize = ControlSize | 'footer' | 'icon'

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  size?: ButtonSize
  loading?: boolean
}

const VARIANTS = {
  primary: `${ACCENT_BUTTON_CLASSES} focus-visible:bg-hover-strong disabled:bg-accent-disabled disabled:text-accent-disabled-fg disabled:opacity-100`,
  secondary: 'bg-surface-2 text-fg hover:bg-hover-strong focus-visible:bg-hover-strong',
  ghost: 'bg-transparent text-fg hover:bg-hover focus-visible:bg-hover-strong',
  outline:
    'border border-line-strong bg-transparent text-fg hover:bg-hover focus-visible:bg-hover-strong',
  soft: 'bg-hover text-fg-2 hover:bg-hover-strong hover:text-fg focus-visible:bg-hover-strong',
  danger:
    'border border-danger/40 bg-transparent text-danger hover:bg-danger/10 focus-visible:bg-hover-strong',
} satisfies Record<ButtonVariant, string>

const SIZES = {
  sm: `${CONTROL_HEIGHT_CLASSES.sm} px-3 text-xs`,
  md: `${CONTROL_HEIGHT_CLASSES.md} px-4 text-sm`,
  lg: `${CONTROL_HEIGHT_CLASSES.lg} px-4 text-sm`,
  footer: `${CONTROL_HEIGHT_CLASSES.md} px-3 text-xs`,
  icon: `${CONTROL_SQUARE_CLASSES.md} p-0`,
} satisfies Record<ButtonSize, string>

/** Native button with variant, size and loading states. */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(props, ref) {
  const {
    variant = 'secondary',
    size = 'md',
    loading: isLoading = false,
    disabled: isDisabled,
    className,
    children,
    type = 'button',
    ...rest
  } = props

  const spinnerTone = variant === 'primary' ? 'disabled' : 'muted'

  return (
    <button
      ref={ref}
      type={type}
      {...rest}
      disabled={isDisabled === true || isLoading}
      aria-busy={isLoading || undefined}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-control font-semibold whitespace-nowrap transition select-none',
        'disabled:pointer-events-none disabled:opacity-40 disabled:transition-none',
        VARIANTS[variant],
        SIZES[size],
        className,
      )}
    >
      {isLoading && <Spinner size={16} tone={spinnerTone} />}
      {children}
    </button>
  )
})
