'use client'

import { type ChangeEvent, type KeyboardEvent, useState } from 'react'
import { isNil, round } from 'lodash-es'

import { Input } from '@/ui/form/Input'

interface AxisInputProps {
  name: string
  value: number
  min?: number

  /** What one press of an arrow key adds. */
  step: number
  onChange: (value: number) => void
}

const DECIMALS = 2

/** Takes a comma too, because half of the world writes 0,5. */
function numberOf(text: string): number | null {
  const value = Number(text.trim().replace(',', '.'))

  if (text.trim() === '' || !Number.isFinite(value)) {
    return null
  }

  return value
}

/** Number with decimals. What is typed stays as typed until the field is left. */
export function AxisInput(props: AxisInputProps) {
  const { name, value, min = Number.NEGATIVE_INFINITY, step } = props
  const [draft, setDraft] = useState<string | null>(null)

  const change = (next: number) => {
    props.onChange(Math.max(min, next))
  }

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const next = numberOf(event.target.value)

    setDraft(event.target.value)

    if (!isNil(next)) {
      change(next)
    }
  }

  const handleBlur = () => {
    setDraft(null)
  }

  const handleKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.currentTarget.blur()
    }

    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      const sign = event.key === 'ArrowUp' ? 1 : -1
      const times = event.shiftKey ? 10 : 1

      event.preventDefault()
      setDraft(null)
      change(round(value + sign * step * times, DECIMALS))
    }
  }

  return (
    <Input
      type="text"
      inputMode="decimal"
      aria-label={name}
      value={draft ?? String(round(value, DECIMALS))}
      onChange={handleChange}
      onBlur={handleBlur}
      onKeyDown={handleKey}
      className="h-7 min-w-0 px-1.5 text-xs"
    />
  )
}
