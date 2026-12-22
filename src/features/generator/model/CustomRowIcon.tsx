import { isNil } from 'lodash-es'

import { iconFor } from './icon-for'
import type { PickerRow } from './picker-groups'

const ENDPOINT_BADGE_CLASSES = 'font-mono font-medium text-fg'
const ENDPOINT_BADGE_STYLE = { fontSize: '11px', lineHeight: '14px' }

interface CustomRowIconProps {
  model: PickerRow
}

/** The model's own icon, or the badge of its endpoint. */
export function CustomRowIcon(props: CustomRowIconProps) {
  const { model } = props
  const icon = iconFor(model)

  if (!isNil(icon)) {
    return icon
  }

  if (isNil(model.badge)) {
    return null
  }

  return (
    <span data-endpoint-badge className={ENDPOINT_BADGE_CLASSES} style={ENDPOINT_BADGE_STYLE}>
      {model.badge}
    </span>
  )
}
