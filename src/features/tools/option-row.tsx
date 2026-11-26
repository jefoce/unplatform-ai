import type { ReactNode } from 'react'

export interface OptionRowProps {
  selected: boolean
  onSelect: () => void
  title: string
  subtitle?: string
  badge?: ReactNode
  disabled?: boolean
  disabledReason?: string
  className?: string
}
