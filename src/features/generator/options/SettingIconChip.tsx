'use client'

import { ChevronDown } from 'lucide-react'
import type { ReactNode } from 'react'

import { SettingsTrigger } from './SettingsTrigger'

interface SettingIconChipProps {
  ariaLabel: string
  tooltip: string
  icon: ReactNode
  label: ReactNode
  title?: string
}

/**
 * Equal-width panel chip with a leading icon, short value and chevron.
 */
export function SettingIconChip(props: SettingIconChipProps) {
  const { ariaLabel, tooltip, icon, label, title } = props

  return (
    <SettingsTrigger ariaLabel={ariaLabel} title={title} tooltip={tooltip} className="px-2">
      <span className="flex size-4 shrink-0 items-center justify-center">{icon}</span>
      <span className="min-w-0 truncate">{label}</span>
      <ChevronDown size={12} aria-hidden className="ml-auto shrink-0" />
    </SettingsTrigger>
  )
}
