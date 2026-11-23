import { Layers2 } from 'lucide-react'

const EDIT_BADGE_CLASSES =
  'absolute top-3 left-3 z-20 inline-flex h-8 items-center gap-1 rounded-full glass-control px-2.5 text-xs font-semibold tabular-nums [--glass-control-tint:var(--glass-tint)] text-fg'

interface EditBadgeProps {
  count: number
}

/**
 * Layers badge on a card whose stack has more than the original version.
 */
export function EditBadge(props: EditBadgeProps) {
  const { count } = props

  if (count < 2) {
    return null
  }

  return (
    <span
      role="img"
      aria-label={`${count} versions`}
      data-edit-badge=""
      className={EDIT_BADGE_CLASSES}
    >
      <Layers2 size={14} aria-hidden />
      <span>{count}</span>
    </span>
  )
}
