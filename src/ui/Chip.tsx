'use client'

import { forwardRef } from 'react'

import { cn } from '@/lib/cn'

import { CONTROL_HEIGHT_CLASSES, type ControlSize } from './control-size'

export type ChipSize = ControlSize | 'bar'

export type ChipVariant = 'default' | 'warning'

interface ChipProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ChipVariant
  size?: ChipSize
}

/**
 * Type scale shared by every setting chip in both bars.
 */
export const CHIP_TEXT_CLASSES = 'text-sm font-semibold'

/**
 * Static badge that mirrors the bar chip: symmetric padding and a line box
 * equal to the content box, so the text sits centered in the pill.
 */
export const SETTING_CHIP_CLASSES =
  'inline-flex h-6 items-center gap-1 whitespace-nowrap rounded-control px-2.5 text-xxs/6 font-semibold'

/**
 * Setting badge with the details surface fill.
 */
export const SETTING_BADGE_CLASSES = `${SETTING_CHIP_CLASSES} bg-surface text-fg`

const BAR_SURFACE_CLASSES = 'rounded-control glass-control text-sm font-semibold'

/**
 * Height, radius, background and text shared by every bar control.
 */
export const BAR_CONTROL_CLASSES = `h-8 ${BAR_SURFACE_CLASSES}`

/**
 * Icon-only button that matches the bar controls.
 */
export const BAR_ICON_CLASSES =
  'flex size-8 shrink-0 items-center justify-center rounded-control glass-control text-sm text-fg-2 transition hover:bg-hover-strong hover:text-fg'

export const CHIP_VARIANTS = {
  default: 'text-fg',
  warning: 'bg-warn text-fg',
} satisfies Record<ChipVariant, string>

export const CHIP_SIZES = {
  sm: `${CONTROL_HEIGHT_CLASSES.sm} gap-1.5 rounded-chip bg-surface-2 px-1.5 text-xs/7 font-medium hover:bg-hover`,
  md: `${CONTROL_HEIGHT_CLASSES.md} ${BAR_SURFACE_CLASSES} gap-1.5 shrink-0 px-2.5 text-sm/9 whitespace-nowrap hover:bg-hover-strong`,
  lg: `${CONTROL_HEIGHT_CLASSES.lg} ${BAR_SURFACE_CLASSES} gap-1.5 shrink-0 px-2.5 text-sm/11 whitespace-nowrap hover:bg-hover-strong`,
  bar: `${BAR_CONTROL_CLASSES} gap-1.5 shrink-0 px-2.5 text-sm/8 whitespace-nowrap hover:bg-hover-strong`,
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
      className={cn(
        'inline-flex items-center',
        CHIP_SIZES[size],
        CHIP_VARIANTS[variant],
        className,
      )}
    >
      {children}
    </button>
  )
})
