'use client'

import { CANVAS_USES, type CanvasShape } from '@/core/editor/canvas-sizes'
import { cn } from '@/lib/cn'
import { RatioIcon } from '@/ui/RatioIcon'

import { setCanvasShape } from './canvas-commands'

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
      className={cn(
        'flex h-17 flex-col items-center justify-center gap-0.5 rounded-chip border border-line bg-surface text-fg-2 hover:bg-hover-strong focus-visible:bg-hover-strong',
        isActive && 'border-accent text-accent',
      )}
    >
      <RatioIcon ratio={shape} size={20} />
      <span className="text-xs font-semibold">{shape}</span>
      <span className="max-w-full truncate px-0.5 text-3xs text-fg-3">{CANVAS_USES[shape]}</span>
    </button>
  )
}
