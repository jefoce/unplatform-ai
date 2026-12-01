import type { ReactNode } from 'react'

import { MODEL_ICON_CLASSES } from './model-row-classes'

interface ModelRowIconProps {
  children: ReactNode
}

/**
 * Icon tile at the left of a model picker row.
 */
export function ModelRowIcon(props: ModelRowIconProps) {
  return (
    <span className={MODEL_ICON_CLASSES} data-model-icon>
      {props.children}
    </span>
  )
}
