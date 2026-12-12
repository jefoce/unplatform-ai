'use client'

import { MASK_BRUSH_MAX_RADIUS_PX, MASK_BRUSH_MIN_RADIUS_PX } from '@/core/constants'
import { cn } from '@/lib/cn'
import { Slider } from '@/ui/Slider'

import { useMaskBrushPreviewStore } from './mask-brush-preview-store'
import { MASK_CONTROL_CLASSES } from './mask-control'
import type { MaskEditorState } from './mask-editor-state'

interface MaskBrushControlsProps {
  editor: MaskEditorState
}

/**
 * Size and feather rows with the preview footprint on hover and press.
 */
export function MaskBrushControls(props: MaskBrushControlsProps) {
  const { editor } = props
  const { radius, hardness } = editor

  const setHovering = useMaskBrushPreviewStore((state) => {
    return state.setHovering
  })

  const setPressed = useMaskBrushPreviewStore((state) => {
    return state.setPressed
  })

  const handleHardnessChange = (value: number) => {
    editor.onHardnessChange(value / 100)
  }

  const handleHover = () => {
    setHovering(true)
  }

  const handleLeave = () => {
    setHovering(false)
    setPressed(false)
  }

  const handlePress = () => {
    setPressed(true)
  }

  const handleRelease = () => {
    setPressed(false)
  }

  return (
    <>
      <div
        onPointerEnter={handleHover}
        onPointerLeave={handleLeave}
        onPointerDown={handlePress}
        onPointerUp={handleRelease}
        className={cn('flex items-center gap-2', MASK_CONTROL_CLASSES)}
      >
        <span className="w-8 text-xxs text-fg-3">Size</span>
        <Slider
          value={radius}
          min={MASK_BRUSH_MIN_RADIUS_PX}
          max={MASK_BRUSH_MAX_RADIUS_PX}
          step={1}
          className="w-28"
          ariaLabel="Brush size"
          onValueChange={editor.onRadiusChange}
        />
        <span className="w-9 text-right text-xxs text-fg-3 tabular-nums">{radius}px</span>
      </div>

      <div
        onPointerEnter={handleHover}
        onPointerLeave={handleLeave}
        onPointerDown={handlePress}
        onPointerUp={handleRelease}
        className={cn('flex items-center gap-2', MASK_CONTROL_CLASSES)}
      >
        <span className="w-8 text-xxs text-fg-3">Feather</span>
        <Slider
          value={Math.round(hardness * 100)}
          min={0}
          max={100}
          step={1}
          className="w-28"
          ariaLabel="Brush hardness"
          onValueChange={handleHardnessChange}
        />
        <span className="w-9 text-right text-xxs text-fg-3 tabular-nums">
          {Math.round(hardness * 100)}%
        </span>
      </div>
    </>
  )
}
