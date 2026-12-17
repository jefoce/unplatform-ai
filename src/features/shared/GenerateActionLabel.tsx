import type { ReactNode } from 'react'

const ACTION_TEXT = 'Generate'
const LABEL_CLASSES = 'whitespace-nowrap uppercase'
const COMPACT_CLASSES = 'flex items-center gap-1.5 text-xs font-bold whitespace-nowrap uppercase'

interface GenerateActionLabelProps {
  isCompact: boolean
  children?: ReactNode
}

/**
 * Shared Generate label for the generator buttons and tool footers.
 */
export function GenerateActionLabel(props: GenerateActionLabelProps) {
  const { isCompact, children } = props

  if (isCompact) {
    return (
      <span data-action-label className={COMPACT_CLASSES}>
        {ACTION_TEXT}
        {children}
      </span>
    )
  }

  return (
    <span data-action-label className={LABEL_CLASSES}>
      {ACTION_TEXT}
      {children}
    </span>
  )
}
