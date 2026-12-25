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

/** One tool of the list, the same tile as effects and transitions. */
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
      className={cn(TILE_CLASSES, 'h-14 gap-1.5', isActive && ACTIVE_TILE_CLASSES)}
    >
      {toolIcon(kind, 16)}
      <span className="max-w-full truncate px-1 text-3xs">{TOOL_CATALOG[kind].label}</span>
    </button>
  )
}
