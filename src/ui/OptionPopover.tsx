'use client'

import { type ReactNode, useState } from 'react'
import { isNil } from 'lodash-es'

import { isOneOf } from '@/core/guards'
import { cn } from '@/lib/cn'

import { CheckItem } from './CheckItem'
import { Chip } from './Chip'
import { Popover, PopoverContent, PopoverTrigger } from './Popover'
import { Tooltip } from './Tooltip'

interface OptionPopoverProps<T extends string> {
  label: string
  options: readonly T[]
  labels?: Readonly<Partial<Record<T, string>>>
  chipLabels?: Readonly<Partial<Record<T, string>>>
  value: T
  onValueChange: (value: T) => void
  icon?: ReactNode
  optionIcon?: (value: T) => ReactNode
  optionDetail?: (value: T) => string | null
  optionDisabled?: (value: T) => boolean
  optionReason?: (value: T) => string | null
  closeOnPick?: boolean
  disabled?: boolean
  className?: string
  contentClassName?: string
  tooltip?: string

  /**
   * Trigger that already wraps its own PopoverTrigger,
   * used instead of the default bar chip.
   */
  trigger?: ReactNode
}

interface OptionRowStateParams<T extends string> {
  option: T
  optionDisabled?: (value: T) => boolean
  optionReason?: (value: T) => string | null
}

interface OptionRowState {
  isDisabled: boolean
  reason: string | null
}

function optionRowState<T extends string>(params: OptionRowStateParams<T>): OptionRowState {
  const { option, optionDisabled, optionReason } = params

  if (optionDisabled?.(option) !== true) {
    return { isDisabled: false, reason: null }
  }

  return { isDisabled: true, reason: optionReason?.(option) ?? null }
}

/**
 * Single-choice option menu with a header, optional icons and details.
 */
export function OptionPopover<T extends string>(props: OptionPopoverProps<T>) {
  const {
    label,
    options,
    labels,
    value,
    icon,
    disabled: isDisabled = false,
    contentClassName,
    trigger,
  } = props

  const [isOpen, setIsOpen] = useState(false)
  const current = labels?.[value] ?? value
  const chip = props.chipLabels?.[value] ?? current

  const handleSelect = (next: string) => {
    if (!isOneOf(options, next)) {
      return
    }

    if (props.optionDisabled?.(next) === true) {
      return
    }

    props.onValueChange(next)

    if (props.closeOnPick !== false) {
      setIsOpen(false)
    }
  }

  let triggerNode: ReactNode = trigger

  if (isNil(triggerNode)) {
    triggerNode = (
      <Tooltip content={props.tooltip ?? `${label}: ${current}`}>
        <PopoverTrigger asChild>
          <Chip
            size="bar"
            aria-label={`${label}: ${current}`}
            disabled={isDisabled}
            className={props.className}
          >
            {!isNil(icon) && (
              <span className="flex size-4 shrink-0 items-center justify-center">{icon}</span>
            )}
            {chip}
          </Chip>
        </PopoverTrigger>
      </Tooltip>
    )
  }

  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      {triggerNode}
      <PopoverContent
        role="radiogroup"
        aria-label={label}
        align="start"
        className={cn('w-52 space-y-1', contentClassName)}
      >
        <p className="px-2 py-1 text-xxs font-medium text-fg-2">{label}</p>
        {options.map((option) => {
          const state = optionRowState({
            option,
            optionDisabled: props.optionDisabled,
            optionReason: props.optionReason,
          })

          return (
            <CheckItem
              key={option}
              value={option}
              label={labels?.[option] ?? option}
              isChecked={option === value}
              isDisabled={state.isDisabled}
              disabledReason={state.reason}
              onSelect={handleSelect}
              icon={props.optionIcon?.(option)}
              detail={state.reason ?? props.optionDetail?.(option) ?? null}
            />
          )
        })}
      </PopoverContent>
    </Popover>
  )
}
