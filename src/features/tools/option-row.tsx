'use client'

import { isEmpty, isNil } from 'lodash-es'
import { Check } from 'lucide-react'
import type { KeyboardEvent, ReactNode } from 'react'

import { isOneOf } from '@/core/guards'
import { cn } from '@/lib/cn'

const ARROW_KEYS = ['ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft'] as const

export interface OptionRowProps {
  selected: boolean
  onSelect: () => void
  title: string
  subtitle?: string
  leading?: ReactNode
  badge?: ReactNode
  disabled?: boolean
  disabledReason?: string
  className?: string
  dataModelOption?: boolean
  trailing?: ReactNode
}

function stateClasses(isSelected: boolean, isDisabled: boolean): string {
  if (isDisabled) {
    return 'opacity-60'
  }

  if (isSelected) {
    return 'glass-control ring-1 ring-line'
  }

  return 'hover:bg-hover'
}

function focusSibling(event: KeyboardEvent<HTMLButtonElement>): void {
  const group = event.currentTarget.closest('[role="radiogroup"]')

  if (isNil(group)) {
    return
  }

  const radios = [...group.querySelectorAll<HTMLButtonElement>('[role="radio"]')]
  const index = radios.indexOf(event.currentTarget)

  if (index === -1) {
    return
  }

  const isPrevious = event.key === 'ArrowUp' || event.key === 'ArrowLeft'
  const step = isPrevious ? -1 : 1
  const next = radios[(index + step + radios.length) % radios.length]

  if (isNil(next)) {
    return
  }

  next.focus()
  next.click()
}

function handleOptionKey(event: KeyboardEvent<HTMLButtonElement>): void {
  if (!isOneOf(ARROW_KEYS, event.key)) {
    return
  }

  event.preventDefault()
  focusSibling(event)
}

/**
 * One selectable row: glass and rim when selected, a check at the end.
 */
export function OptionRow(props: OptionRowProps) {
  const { selected: isSelected, title, subtitle, badge } = props
  const isDisabled = props.disabled ?? false
  const isActive = isSelected && !isDisabled
  const tabIndex = isActive ? 0 : -1
  const selectedState = isSelected ? 'true' : undefined
  const modelOptionState = props.dataModelOption === true ? '' : undefined
  const disabledTitle = isDisabled ? props.disabledReason : undefined

  return (
    <div
      className={cn(
        'flex items-center gap-1 rounded-control pr-1 transition',
        stateClasses(isSelected, isDisabled),
        props.className,
      )}
    >
      <button
        type="button"
        role="radio"
        aria-checked={isSelected}
        aria-disabled={isDisabled}
        title={disabledTitle}
        tabIndex={tabIndex}
        data-selected={selectedState}
        data-model-option={modelOptionState}
        disabled={isDisabled}
        onClick={props.onSelect}
        onKeyDown={handleOptionKey}
        className="flex min-w-0 flex-1 items-center gap-2 rounded-control px-2 py-1.5 text-left"
      >
        {props.leading}
        <span data-option-text className="flex min-w-0 flex-1 flex-col">
          <span className="block text-xs font-medium wrap-break-word text-fg">{title}</span>
          {!isNil(subtitle) && !isEmpty(subtitle) && (
            <span className="block text-xxs wrap-break-word text-fg-3">{subtitle}</span>
          )}
          {badge}
        </span>
        <span data-option-check className="flex size-3.5 shrink-0 items-center justify-center">
          <Check
            size={14}
            aria-hidden
            className={cn('text-accent opacity-70', !isActive && 'invisible')}
          />
        </span>
      </button>
      {props.trailing}
    </div>
  )
}
