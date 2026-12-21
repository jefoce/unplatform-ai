'use client'

import type { ReactNode } from 'react'

import { OptionPopover } from '@/ui/OptionPopover'

import { SettingIconChip } from './SettingIconChip'

interface SettingsOptionPopoverProps<T extends string> {
  label: string
  options: readonly T[]
  labels: Readonly<Partial<Record<T, string>>>
  value: T
  icon: ReactNode
  onValueChange: (value: string) => void
}

/**
 * One equal-width settings chip that opens a single-choice menu.
 */
export function SettingsOptionPopover<T extends string>(props: SettingsOptionPopoverProps<T>) {
  const { label, options, labels, value, icon } = props
  const current = labels[value] ?? value

  return (
    <OptionPopover
      label={label}
      options={options}
      labels={labels}
      value={value}
      onValueChange={props.onValueChange}
      trigger={
        <SettingIconChip
          ariaLabel={`${label}: ${current}`}
          tooltip={`${label}: ${current}`}
          icon={icon}
          label={current}
        />
      }
    />
  )
}
