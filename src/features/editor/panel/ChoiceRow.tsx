'use client'

import { ChevronDown } from 'lucide-react'

import { OptionPopover } from '@/ui/OptionPopover'
import { PopoverTrigger } from '@/ui/Popover'

import { PointSpace } from './PointSpace'

interface ChoiceRowProps<T extends string> {
  label: string
  options: readonly T[]
  labels: Readonly<Record<T, string>>
  details?: Readonly<Partial<Record<T, string>>>
  value: T
  isDisabled?: boolean
  onChange: (value: T) => void
}

/** Label and a list of choices on one line, like the sliders around it. */
export function ChoiceRow<T extends string>(props: ChoiceRowProps<T>) {
  const { label, options, labels, details, value, isDisabled } = props

  const detailOf = (option: T): string | null => {
    return details?.[option] ?? null
  }

  const trigger = (
    <PopoverTrigger asChild>
      <button
        type="button"
        aria-label={`${label}: ${labels[value]}`}
        disabled={isDisabled}
        className="flex h-8 min-w-0 flex-1 items-center justify-between gap-2 rounded-control glass-control px-3 text-xs text-fg hover:bg-hover-strong focus-visible:bg-hover-strong disabled:opacity-50"
      >
        <span className="truncate">{labels[value]}</span>
        <ChevronDown size={12} className="shrink-0 text-fg-3" aria-hidden />
      </button>
    </PopoverTrigger>
  )

  return (
    <div data-choice={label} className="flex h-9 items-center gap-1">
      <span className="w-21 shrink-0 truncate text-xs text-fg-3">{label}</span>
      <OptionPopover
        label={label}
        options={options}
        labels={labels}
        value={value}
        optionDetail={detailOf}
        disabled={isDisabled}
        onValueChange={props.onChange}
        trigger={trigger}
      />
      <PointSpace />
    </div>
  )
}
