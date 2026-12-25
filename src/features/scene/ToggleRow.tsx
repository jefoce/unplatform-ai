'use client'

import { Switch } from '@/ui/form/Switch'

interface ToggleRowProps {
  label: string
  isOn: boolean
  onChange: (isOn: boolean) => void
}

export function ToggleRow(props: ToggleRowProps) {
  return (
    <div className="flex items-center justify-between text-xs text-fg-2">
      <span>{props.label}</span>
      <Switch checked={props.isOn} onCheckedChange={props.onChange} aria-label={props.label} />
    </div>
  )
}
