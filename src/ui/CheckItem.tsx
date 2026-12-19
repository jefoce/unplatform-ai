'use client'

import { type KeyboardEvent, type ReactNode, useId } from 'react'
import { isEmpty, isNil } from 'lodash-es'
import { Check } from 'lucide-react'

import { isOneOf } from '@/core/guards'
import { cn } from '@/lib/cn'

const ARROW_KEYS = ['ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft'] as const

const ITEM_CLASSES =
  'flex min-h-8 w-full items-center gap-2 rounded-control px-2 py-1.5 text-left hover:bg-hover-strong focus-visible:bg-hover'

interface CheckItemProps {
  label: string
  value: string
  isChecked: boolean
  onSelect: (value: string) => void
  icon?: ReactNode
  detail?: string | null
  className?: string
  isDisabled?: boolean
  disabledReason?: string | null
}

interface CheckItemClassParams {
  isChecked: boolean
  isDisabled: boolean
  className?: string
}

function checkItemClasses(params: CheckItemClassParams): string {
  const { isChecked, isDisabled, className } = params

  return cn(
    ITEM_CLASSES,
    isChecked && 'bg-hover',
    isDisabled && 'cursor-not-allowed opacity-60 hover:bg-transparent',
    className,
  )
}

function radioTabIndex(isChecked: boolean): number {
  if (isChecked) {
    return 0
  }

  return -1
}

function isDisabledRadio(radio: HTMLButtonElement): boolean {
  return radio.getAttribute('aria-disabled') === 'true'
}

interface NextEnabledRadioParams {
  radios: HTMLButtonElement[]
  index: number
  step: number
}

function nextEnabledRadio(params: NextEnabledRadioParams): HTMLButtonElement | null {
  const { radios, index, step } = params

  for (let offset = 1; offset <= radios.length; offset += 1) {
    const candidate =
      radios[(((index + step * offset) % radios.length) + radios.length) % radios.length]

    if (!isNil(candidate) && !isDisabledRadio(candidate)) {
      return candidate
    }
  }

  return null
}

function disabledTitle(isDisabled: boolean, reason: string | null | undefined): string | undefined {
  if (!isDisabled) {
    return undefined
  }

  return reason ?? undefined
}

function selectedAttr(isChecked: boolean): string | undefined {
  if (isChecked) {
    return 'true'
  }

  return undefined
}

/**
 * One radio row with an optional icon, detail line and check.
 */
export function CheckItem(props: CheckItemProps) {
  const { label, value, isChecked, icon, detail } = props
  const isDisabled = props.isDisabled ?? false
  const checkClass = cn('shrink-0 text-accent', !isChecked && 'invisible')
  const reasonId = useId()
  const reason = props.disabledReason ?? ''
  const hasReason = isDisabled && !isEmpty(reason)
  const describedBy = hasReason ? reasonId : undefined
  const isNativeDisabled = isDisabled && !isChecked

  const handleClick = () => {
    if (isDisabled) {
      return
    }

    props.onSelect(value)
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (!isOneOf(ARROW_KEYS, event.key)) {
      return
    }

    event.preventDefault()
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
    const next = nextEnabledRadio({ radios, index, step })

    if (isNil(next)) {
      return
    }

    next.focus()
    next.click()
  }

  return (
    <button
      type="button"
      role="radio"
      aria-checked={isChecked}
      aria-disabled={isDisabled}
      aria-describedby={describedBy}
      title={disabledTitle(isDisabled, props.disabledReason)}
      tabIndex={radioTabIndex(isChecked)}
      data-selected={selectedAttr(isChecked)}
      disabled={isNativeDisabled}
      onClick={handleClick}
      onKeyDown={handleKeyDown}
      className={checkItemClasses({ isChecked, isDisabled, className: props.className })}
    >
      {!isNil(icon) && (
        <span className="flex size-4 shrink-0 items-center justify-center">{icon}</span>
      )}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-sm/5">{label}</span>
        {!isNil(detail) && <span className="text-xxs text-fg-2">{detail}</span>}
      </span>
      <Check size={14} aria-hidden className={checkClass} />
      {hasReason && (
        <span id={reasonId} className="sr-only">
          {reason}
        </span>
      )}
    </button>
  )
}
