import type { ReactNode } from 'react'

import type { ControlSize } from './control-size'

export interface SegmentedOption<T extends string> {
  value: T
  label: ReactNode
  icon?: ReactNode
  disabled?: boolean
  disabledReason?: string
  dataDemo?: string
}

export interface SegmentedControlProps<T extends string> {
  options: SegmentedOption<T>[]
  value: T
  onChange: (value: T) => void
  size?: ControlSize
  label?: string
  className?: string
}

/**
 * Shared box for one segmented control item. Selection changes color and fill
 * only, so the item never changes size.
 */
export const SEGMENTED_ITEM_CLASSES =
  'inline-flex items-center justify-center rounded-[calc(var(--radius-control)-2px)] transition disabled:pointer-events-none disabled:opacity-40'
