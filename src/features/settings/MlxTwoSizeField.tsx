'use client'

import { Switch } from '@/ui/form/Switch'

interface MlxTwoSizeFieldProps {
  isOn: boolean
  onChange: (isOn: boolean) => void
}

/** Draws the first steps of a clip with references small, and the rest at full size. */
export function MlxTwoSizeField(props: MlxTwoSizeFieldProps) {
  return (
    <div className="space-y-1">
      <Switch
        label="Draw small first, then full size"
        checked={props.isOn}
        onCheckedChange={props.onChange}
      />
      <p className="text-xxs text-fg-2">
        For 480p clips with references. Faces and objects came out cleaner in our test. Other sizes
        are drawn as before.
      </p>
    </div>
  )
}
