'use client'

import { cn } from '@/lib/cn'

import { CONTROL_HEIGHT_CLASSES, type ControlSize } from './control-size'
import { SegmentedTab, type SegmentedTabOption } from './SegmentedTab'

interface SegmentedTabsProps {
  options: SegmentedTabOption[]
  value: string
  onValueChange: (value: string) => void
  className?: string
  size?: ControlSize
}

const SIZE_CLASSES = {
  sm: `${CONTROL_HEIGHT_CLASSES.sm} text-xs`,
  md: `${CONTROL_HEIGHT_CLASSES.md} text-sm`,
  lg: `${CONTROL_HEIGHT_CLASSES.lg} text-sm`,
} satisfies Record<ControlSize, string>

/**
 * Controlled segmented tab control.
 */
export function SegmentedTabs(props: SegmentedTabsProps) {
  const { options, value, className, size = 'md' } = props
  const sizeClass = SIZE_CLASSES[size]

  return (
    <div
      role="tablist"
      className={cn('grid gap-0 rounded-xl glass-control p-0.5', className)}
      style={{ gridTemplateColumns: `repeat(${Math.max(options.length, 1)}, minmax(0, 1fr))` }}
    >
      {options.map((option) => {
        return (
          <SegmentedTab
            key={option.value}
            option={option}
            isActive={option.value === value}
            sizeClass={sizeClass}
            onValueChange={props.onValueChange}
          />
        )
      })}
    </div>
  )
}
