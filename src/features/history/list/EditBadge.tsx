import { Layers2 } from 'lucide-react'

const EDIT_BADGE_CLASSES =
  'absolute top-3 left-3 z-20 inline-flex h-6 items-center gap-1 rounded-md bg-white/5 px-1.5 font-mono text-xxs text-fg-2'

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
      <span className="tabular-nums">{count}</span>
    </span>
  )
}
