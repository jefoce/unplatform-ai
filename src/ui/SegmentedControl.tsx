'use client'

import { Fragment } from 'react'
import { isNil } from 'lodash-es'

import { cn } from '@/lib/cn'

import { CONTROL_HEIGHT_CLASSES, type ControlSize } from './control-size'
import {
  SEGMENTED_ITEM_CLASSES,
  type SegmentedControlProps,
  type SegmentedOption,
} from './segmented-control'
import { Tooltip } from './Tooltip'

interface PillStyle {
  left: string
  width: string
}

const SIZE_CLASSES = {
  sm: `${CONTROL_HEIGHT_CLASSES.sm} text-xs`,
  md: `${CONTROL_HEIGHT_CLASSES.md} text-sm`,
  lg: `${CONTROL_HEIGHT_CLASSES.lg} text-sm`,
} satisfies Record<ControlSize, string>

/** Column of an item without a visible name. */
const ICON_WIDTH = '2.25rem'

/** Column of the hairline between two groups. The line stands in its middle. */
const DIVIDER_WIDTH = '0.625rem'

function countDividers<T extends string>(options: SegmentedOption<T>[]): number {
  return options.filter((option) => {
    return option.hasDivider === true
  }).length
}

/** Place of the pill under the selected item. Icon columns are fixed, the rest share the space. */
function pillStyle<T extends string>(options: SegmentedOption<T>[], value: T): PillStyle | null {
  const active = options.findIndex((option) => {
    return option.value === value
  })

  if (active === -1) {
    return null
  }

  const icons = options.filter((option) => {
    return option.isIconOnly === true
  })

  const iconsBefore = options.slice(0, active).filter((option) => {
    return option.isIconOnly === true
  })

  const texts = Math.max(1, options.length - icons.length)
  const dividers = countDividers(options)
  const dividersBefore = countDividers(options.slice(0, active + 1))
  const fixed = `${icons.length} * ${ICON_WIDTH} - ${dividers} * ${DIVIDER_WIDTH}`
  const share = `(100% - 0.25rem - ${fixed}) / ${texts}`
  const isIcon = options[active]?.isIconOnly === true
  const width = isIcon ? ICON_WIDTH : `calc(${share})`
  const textsBefore = active - iconsBefore.length

  return {
    width,
    left: `calc(0.125rem + ${dividersBefore} * ${DIVIDER_WIDTH} + ${iconsBefore.length} * ${ICON_WIDTH} + ${textsBefore} * (${share}))`,
  }
}

/** Grid columns: one for every item, and a narrow one for every hairline. */
function columnsOf<T extends string>(options: SegmentedOption<T>[]): string {
  const columns = options.flatMap((option) => {
    const isIcon = option.isIconOnly === true
    const column = isIcon ? ICON_WIDTH : 'minmax(0, 1fr)'

    if (option.hasDivider === true) {
      return [DIVIDER_WIDTH, column]
    }

    return [column]
  })

  return columns.join(' ')
}

/**
 * Controlled segmented control.
 * The item box keeps its size when the selection changes.
 */
export function SegmentedControl<T extends string>(props: SegmentedControlProps<T>) {
  const { options, value, size = 'md', label, className } = props

  const pill = pillStyle(options, value)

  return (
    <div
      role="tablist"
      aria-label={label}
      className={cn('relative grid gap-0 rounded-control glass-control p-0.5', className)}
      style={{ gridTemplateColumns: columnsOf(options) }}
    >
      {!isNil(pill) && (
        <span
          data-segment-pill
          className="pointer-events-none absolute inset-y-0.5 p-0.5 ui-glide"
          style={pill}
          aria-hidden
        >
          <span className="block size-full rounded-control-inner bg-hover-strong shadow-pill" />
        </span>
      )}
      {options.map((option) => {
        const isActive = option.value === value
        const isIconOnly = option.isIconOnly === true
        const paddingClass = isIconOnly ? 'px-0' : 'gap-1.5 px-2.5'
        const labelClass = isIconOnly ? 'sr-only' : 'relative whitespace-nowrap'
        const toneClass = isActive ? 'text-fg' : 'text-fg-2 hover:text-fg'

        const handleSelect = () => {
          props.onChange(option.value)
        }

        const item = (
          <button
            type="button"
            role="tab"
            data-demo-workspace={option.dataDemo}
            aria-selected={isActive}
            title={option.disabledReason}
            disabled={option.disabled}
            onClick={handleSelect}
            className={cn(
              SEGMENTED_ITEM_CLASSES,
              'relative shrink-0 font-semibold',
              paddingClass,
              SIZE_CLASSES[size],
              toneClass,
            )}
          >
            {!isNil(option.icon) && (
              <span className="relative inline-flex size-4 shrink-0 items-center justify-center">
                {option.icon}
              </span>
            )}
            <span className={labelClass}>{option.label}</span>
          </button>
        )

        return (
          <Fragment key={option.value}>
            {option.hasDivider === true && (
              <span
                data-segment-divider
                className="my-1.5 w-px justify-self-center bg-line-strong"
                aria-hidden
              />
            )}
            {!isIconOnly && item}
            {isIconOnly && (
              <Tooltip content={option.label} side="bottom">
                {item}
              </Tooltip>
            )}
          </Fragment>
        )
      })}
    </div>
  )
}
