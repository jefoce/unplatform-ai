import type { LucideIcon } from 'lucide-react'

import { cn } from '@/lib/cn'

interface IconTileProps {
  label: string
  icon: LucideIcon
  isActive: boolean
  onClick: () => void
}

/** Small tile with an icon over its name. */
export function IconTile(props: IconTileProps) {
  const { label, isActive } = props
  const Icon = props.icon

  return (
    <button
      type="button"
      aria-pressed={isActive}
      onClick={props.onClick}
      className={cn(
        'flex h-13 flex-col items-center justify-center gap-1 rounded-chip border border-line bg-surface text-fg-2 transition duration-200 ease-out ui-press hover:bg-hover-strong focus-visible:bg-hover-strong',
        isActive && 'border-accent text-accent',
      )}
    >
      <Icon size={15} aria-hidden />
      <span className="max-w-full truncate px-0.5 text-3xs">{label}</span>
    </button>
  )
}
