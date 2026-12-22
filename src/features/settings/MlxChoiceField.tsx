'use client'

import { ChevronDown } from 'lucide-react'

import { OptionPopover } from '@/ui/OptionPopover'
import { PopoverTrigger } from '@/ui/Popover'

interface MlxChoiceFieldProps {
  label: string
  options: readonly string[]
  labels?: Readonly<Partial<Record<string, string>>>
  value: string
  onChange: (value: string) => void
}

/** A labelled menu that shows its current choice across the whole width. */
export function MlxChoiceField(props: MlxChoiceFieldProps) {
  const { label, options, labels = {}, value } = props

  return (
    <div className="space-y-1">
      <p className="text-xs font-medium text-fg">{label}</p>
      <OptionPopover
        label={label}
        options={options}
        labels={labels}
        value={value}
        onValueChange={props.onChange}
        contentClassName="max-h-[min(50vh,20rem)] w-80 overflow-y-auto"
        trigger={
          <PopoverTrigger asChild>
            <button
              type="button"
              aria-label={`${label}: ${labels[value] ?? value}`}
              className="flex h-9 w-full items-center gap-2 rounded-control glass-control px-3 text-xs text-fg hover:bg-hover-strong"
            >
              <span className="min-w-0 truncate">{labels[value] ?? value}</span>
              <ChevronDown size={12} aria-hidden className="ml-auto shrink-0" />
            </button>
          </PopoverTrigger>
        }
      />
    </div>
  )
}
