'use client'

import { TOOL_CATALOG } from '@/core/tools/tool-catalog'
import type { ToolKind } from '@/core/tools/tool-kind'
import { toolIcon } from '@/features/tools/tool-menu-items'
import { cn } from '@/lib/cn'

import { ACTIVE_TILE_CLASSES, TILE_CLASSES } from '../editor-classes'

interface ClipToolTileProps {
  kind: ToolKind
  isActive: boolean
  onPick: (kind: ToolKind) => void
}

/** One tool of the list, a square with its icon and name. */
export function ClipToolTile(props: ClipToolTileProps) {
  const { kind, isActive } = props

  const handleClick = () => {
    props.onPick(kind)
  }

  return (
    <button
      type="button"
      data-clip-tool={kind}
      aria-pressed={isActive}
      onClick={handleClick}
      className={cn(
        TILE_CLASSES,
        'aspect-square gap-2 rounded-control',
        isActive && ACTIVE_TILE_CLASSES,
      )}
    >
      {toolIcon(kind, 22)}
      <span className="max-w-full px-1 text-center text-xs font-medium text-balance">
        {TOOL_CATALOG[kind].label}
      </span>
    </button>
  )
}
