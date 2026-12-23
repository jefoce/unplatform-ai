import type { ReactNode } from 'react'

import { MODEL_TITLE_CLASSES } from './model-row-classes'

interface ModelRowTitleProps {
  label: string
  hint: string
  children: ReactNode
}

/**
 * Truncated model name in a picker row header, with its hover hint.
 */
export function ModelRowTitle(props: ModelRowTitleProps) {
  const { label, hint, children } = props

  return (
    <span data-model-title title={hint} className={MODEL_TITLE_CLASSES}>
      {label}
      {children}
    </span>
  )
}
