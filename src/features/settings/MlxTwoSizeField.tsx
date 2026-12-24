'use client'

import { Switch } from '@/ui/form/Switch'

interface MlxTwoSizeFieldProps {
  isOn: boolean
  onChange: (isOn: boolean) => void
}

/** Draws a clip with references small first, then at full size with the motion fix. */
export function MlxTwoSizeField(props: MlxTwoSizeFieldProps) {
  return (
    <div className="space-y-1">
      <Switch
        label="Cleaner faces and motion"
        checked={props.isOn}
        onCheckedChange={props.onChange}
      />
      <p className="text-xxs text-fg-2">
        For 480p clips with references: draws small first, then at full size with the motion fix.
        Other sizes are drawn as before.
      </p>
    </div>
  )
}
