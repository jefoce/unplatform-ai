'use client'

import { isNil } from 'lodash-es'

import { cn } from '@/lib/cn'

import { CONTROL_HEIGHT_CLASSES, type ControlSize } from './control-size'
import { SEGMENTED_ITEM_CLASSES, type SegmentedControlProps } from './segmented-control'

const SIZE_CLASSES = {
  sm: `${CONTROL_HEIGHT_CLASSES.sm} text-xs`,
  md: `${CONTROL_HEIGHT_CLASSES.md} text-sm`,
  lg: `${CONTROL_HEIGHT_CLASSES.lg} text-sm`,
} satisfies Record<ControlSize, string>

/**
 * Controlled segmented control.
 * The item box keeps its size when the selection changes.
 */
export function SegmentedControl<T extends string>(props: SegmentedControlProps<T>) {
  const { options, value, size = 'md', label, className } = props

  const columns = `repeat(${String(Math.max(options.length, 1))}, minmax(0, 1fr))`

  return (
    <div
      role="tablist"
      aria-label={label}
      className={cn('grid gap-0 rounded-control glass-control p-0.5', className)}
      style={{ gridTemplateColumns: columns }}
    >
      {options.map((option) => {
        const isActive = option.value === value
        const toneClass = isActive ? 'text-fg' : 'text-fg-2 hover:text-fg'

        const handleSelect = () => {
          props.onChange(option.value)
        }

        return (
          <button
            key={option.value}
            type="button"
            role="tab"
            data-demo-workspace={option.dataDemo}
            aria-selected={isActive}
            title={option.disabledReason}
            disabled={option.disabled}
            onClick={handleSelect}
            className={cn(
              SEGMENTED_ITEM_CLASSES,
              'relative shrink-0 gap-1.5 px-2.5 font-semibold',
              SIZE_CLASSES[size],
              toneClass,
            )}
          >
            {isActive && (
              <span
                className="absolute inset-0.5 rounded-[calc(var(--radius-control)-2px)] bg-hover-strong shadow-pill"
                aria-hidden
              />
            )}
            {!isNil(option.icon) && (
              <span className="relative inline-flex size-4 shrink-0 items-center justify-center">
                {option.icon}
              </span>
            )}
            <span className="relative whitespace-nowrap">{option.label}</span>
          </button>
        )
      })}
    </div>
  )
}
