'use client'

import { forwardRef } from 'react'

import { cn } from '@/lib/cn'

import { CONTROL_HEIGHT_CLASSES, type ControlSize } from './control-size'

export type ChipSize = ControlSize | 'bar'

type ChipVariant = 'default' | 'warning'

interface ChipProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ChipVariant
  size?: ChipSize
}

/**
 * Type scale shared by every setting chip in both bars.
 */
export const CHIP_TEXT_CLASSES = 'text-sm font-semibold'

const BAR_SURFACE_CLASSES =
  'rounded-lg glass-control [--glass-control-tint:var(--glass-tint)] text-sm font-semibold'

/**
 * Height, radius, background and text shared by every bar control.
 */
export const BAR_CONTROL_CLASSES = `h-8 ${BAR_SURFACE_CLASSES}`

/**
 * Icon-only button that matches the bar controls.
 */
export const BAR_ICON_CLASSES =
  'flex size-8 shrink-0 items-center justify-center rounded-lg glass-control [--glass-control-tint:var(--glass-tint)] text-sm text-fg-2 transition hover:[--glass-control-tint:var(--color-hover-strong)] hover:text-fg'

const VARIANTS = {
  default: 'text-fg',
  warning: 'bg-warn text-white',
} satisfies Record<ChipVariant, string>

const SIZES = {
  sm: `${CONTROL_HEIGHT_CLASSES.sm} gap-1.5 rounded-lg bg-page-2 px-1.5 text-xs/4 font-medium hover:bg-hover`,
  md: `${CONTROL_HEIGHT_CLASSES.md} ${BAR_SURFACE_CLASSES} gap-1.5 shrink-0 px-2.5 whitespace-nowrap hover:bg-hover-strong`,
  lg: `${CONTROL_HEIGHT_CLASSES.lg} ${BAR_SURFACE_CLASSES} gap-1.5 shrink-0 px-2.5 whitespace-nowrap hover:bg-hover-strong`,
  bar: `${BAR_CONTROL_CLASSES} gap-1.5 shrink-0 px-2.5 whitespace-nowrap hover:bg-hover-strong`,
} satisfies Record<ChipSize, string>

/**
 * Prompt chip, also usable as a popover trigger.
 */
export const Chip = forwardRef<HTMLButtonElement, ChipProps>(function Chip(props, ref) {
  const { variant = 'default', size = 'sm', className, children, type = 'button', ...rest } = props

  return (
    <button
      ref={ref}
      type={type}
      {...rest}
      className={cn('inline-flex items-center', SIZES[size], VARIANTS[variant], className)}
    >
      {children}
    </button>
  )
})
