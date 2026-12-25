'use client'

import { Switch } from '@/ui/form/Switch'

interface SwitchRowProps {
  label: string
  isOn: boolean
  onChange: (isOn: boolean) => void
}

/** Label and switch on one line, like the choices around it. */
export function SwitchRow(props: SwitchRowProps) {
  const { label, isOn } = props

  return (
    <div className="flex h-8 items-center gap-2">
      <span className="w-20 shrink-0 text-xs text-fg-3">{label}</span>
      <Switch checked={isOn} onCheckedChange={props.onChange} aria-label={label} />
    </div>
  )
}
