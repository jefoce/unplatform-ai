import { Check } from 'lucide-react'

import { MODEL_CHECK_CLASSES, modelCheckIconClasses } from './model-row-classes'

interface ModelRowCheckProps {
  isSelected: boolean
}

/**
 * Selected check at the right of a model picker row.
 */
export function ModelRowCheck(props: ModelRowCheckProps) {
  return (
    <span data-model-check className={MODEL_CHECK_CLASSES}>
      <Check size={14} className={modelCheckIconClasses(props.isSelected)} />
    </span>
  )
}
