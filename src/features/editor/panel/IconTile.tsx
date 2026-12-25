import type { LucideIcon } from 'lucide-react'

import { cn } from '@/lib/cn'

import { ACTIVE_TILE_CLASSES, TILE_CLASSES } from '../editor-classes'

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
      className={cn(TILE_CLASSES, 'h-14 gap-1', isActive && ACTIVE_TILE_CLASSES)}
    >
      <Icon size={15} aria-hidden />
      <span className="max-w-full truncate px-0.5 text-xxs">{label}</span>
    </button>
  )
}
