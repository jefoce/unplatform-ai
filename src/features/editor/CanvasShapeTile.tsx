'use client'

import { CANVAS_USES, type CanvasShape } from '@/core/editor/canvas-sizes'
import { cn } from '@/lib/cn'
import { RatioIcon } from '@/ui/RatioIcon'

import { setCanvasShape } from './canvas-commands'
import { ACTIVE_TILE_CLASSES, TILE_CLASSES } from './editor-classes'

interface CanvasShapeTileProps {
  shape: CanvasShape
  isActive: boolean
}

export function CanvasShapeTile(props: CanvasShapeTileProps) {
  const { shape, isActive } = props

  const handleClick = () => {
    setCanvasShape(shape)
  }

  return (
    <button
      type="button"
      role="radio"
      aria-checked={isActive}
      data-canvas-shape={shape}
      onClick={handleClick}
      className={cn(TILE_CLASSES, 'h-17 gap-0.5', isActive && ACTIVE_TILE_CLASSES)}
    >
      <RatioIcon ratio={shape} size={20} />
      <span className="text-xs font-semibold">{shape}</span>
      <span className="max-w-full truncate px-0.5 text-3xs text-fg-3">{CANVAS_USES[shape]}</span>
    </button>
  )
}
