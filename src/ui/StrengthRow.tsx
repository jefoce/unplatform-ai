'use client'

import { isNil } from 'lodash-es'

import { cn } from '@/lib/cn'

import { Slider } from './Slider'

const FULL_STRENGTH = 100
const STEP = 5

interface StrengthRowProps {
  id: string
  name: string

  /** Small line under the name. */
  hint?: string | null

  /** 0 to 100. 0 is off. */
  value: number
  onChange: (id: string, value: number) => void
}

/** One named effect with its strength in percent. */
export function StrengthRow(props: StrengthRowProps) {
  const { id, name, value, hint } = props
  const isOff = value === 0

  const handleValueChange = (next: number) => {
    props.onChange(id, next)
  }

  return (
    <div data-strength={id} className="space-y-0.5">
      <div className="flex items-center justify-between gap-3 text-xs">
        <span className={cn('min-w-0 truncate text-fg', isOff && 'text-fg-2')} title={name}>
          {name}
        </span>
        <span className="shrink-0 text-fg-2 tabular-nums">{value}%</span>
      </div>
      {!isNil(hint) && (
        <p className="truncate text-xxs text-fg-2" title={hint}>
          {hint}
        </p>
      )}
      <Slider
        size="sm"
        ariaLabel={`${name} strength`}
        value={value}
        min={0}
        max={FULL_STRENGTH}
        step={STEP}
        onValueChange={handleValueChange}
      />
    </div>
  )
}
