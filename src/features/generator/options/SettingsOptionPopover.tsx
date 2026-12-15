'use client'

import { ChevronDown } from 'lucide-react'

import { OptionPopover } from '@/ui/OptionPopover'

import { SettingsTrigger } from './SettingsTrigger'

interface SettingsOptionPopoverProps<T extends string> {
  label: string
  options: readonly T[]
  labels: Readonly<Partial<Record<T, string>>>
  value: T
  onValueChange: (value: string) => void
}

/**
 * One equal-width settings trigger that opens a single-choice menu.
 */
export function SettingsOptionPopover<T extends string>(props: SettingsOptionPopoverProps<T>) {
  const { label, options, labels, value } = props

  return (
    <OptionPopover
      label={label}
      options={options}
      labels={labels}
      value={value}
      onValueChange={props.onValueChange}
      trigger={
        <SettingsTrigger
          ariaLabel={`${label}: ${labels[value] ?? value}`}
          title={`${label}: ${labels[value] ?? value}`}
        >
          {label}: {labels[value] ?? value}
          <ChevronDown size={12} aria-hidden className="ml-auto" />
        </SettingsTrigger>
      }
    />
  )
}
