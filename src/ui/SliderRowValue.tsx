'use client'

import type { FocusEvent, KeyboardEvent } from 'react'

interface SliderRowValueProps {
  label: string
  value: number
  text: string
  isEditing: boolean
  isDisabled: boolean
  onEdit: () => void
  onCancel: () => void
  onSubmit: (value: number) => void
}

function handleFocus(event: FocusEvent<HTMLInputElement>): void {
  event.currentTarget.select()
}

/**
 * Value at the right end of a slider row. A click turns it into a field.
 */
export function SliderRowValue(props: SliderRowValueProps) {
  const { label, value, text, isEditing, isDisabled } = props

  const submit = (raw: string): void => {
    const typed = Number(raw.replace(',', '.'))

    if (raw.trim() === '' || !Number.isFinite(typed)) {
      props.onCancel()

      return
    }

    props.onSubmit(typed)
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    event.stopPropagation()

    if (event.key === 'Enter') {
      submit(event.currentTarget.value)
    }

    if (event.key === 'Escape') {
      event.preventDefault()
      props.onCancel()
    }
  }

  const handleBlur = (event: FocusEvent<HTMLInputElement>): void => {
    submit(event.currentTarget.value)
  }

  if (isEditing) {
    return (
      <input
        type="text"
        inputMode="decimal"
        aria-label={`${label} value`}
        defaultValue={String(value)}
        autoFocus
        onFocus={handleFocus}
        onBlur={handleBlur}
        onKeyDown={handleKeyDown}
        className="absolute inset-y-1 right-1 w-14 rounded-chip bg-surface px-2 text-right text-xs text-fg tabular-nums outline-none"
      />
    )
  }

  return (
    <button
      type="button"
      aria-label={`Type ${label}`}
      disabled={isDisabled}
      onClick={props.onEdit}
      className="absolute inset-y-0 right-0 flex min-w-10 items-center justify-end pr-3 text-xs text-fg tabular-nums"
    >
      {text}
    </button>
  )
}
