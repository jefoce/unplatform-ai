import { isNil } from 'lodash-es'
import type { LucideIcon } from 'lucide-react'

interface ModelBadgeProps {
  icon: LucideIcon
  text?: string | null
  label?: string
}

/**
 * Capability badge in a model row.
 * Renders nothing without a text or label.
 */
export function ModelBadge(props: ModelBadgeProps) {
  const { icon: Icon, text, label } = props

  if (isNil(text) && isNil(label)) {
    return null
  }

  return (
    <span
      aria-label={label}
      data-model-badge
      className="inline-flex h-6 items-center gap-1 rounded-chip bg-model-badge px-1.5 text-xs text-fg-2"
    >
      <Icon size={12} aria-hidden />
      {text}
    </span>
  )
}
