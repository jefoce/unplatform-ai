'use client'

import { isNil } from 'lodash-es'

import { useMaskBrushPreviewStore } from './mask-brush-preview-store'

interface MaskBrushPreviewProps {
  radius: number
  hardness: number
  displayScale: number | null
}

/**
 * Brush footprint at the stage center while a size slider is active.
 */
export function MaskBrushPreview(props: MaskBrushPreviewProps) {
  const { radius, hardness, displayScale } = props

  const isHovering = useMaskBrushPreviewStore((state) => {
    return state.isHovering
  })

  const isPressed = useMaskBrushPreviewStore((state) => {
    return state.isPressed
  })

  const isShown = isHovering || isPressed

  if (isNil(displayScale)) {
    return null
  }

  const diameter = Math.max(2, radius * 2 * displayScale)
  const hardStop = Math.round(Math.min(1, Math.max(0, hardness)) * 100)

  const background = isPressed
    ? 'transparent'
    : `radial-gradient(circle, color-mix(in srgb, var(--color-accent) 30%, transparent) 0%, color-mix(in srgb, var(--color-accent) 30%, transparent) ${String(hardStop)}%, transparent 100%)`

  const opacity = isShown ? 1 : 0

  return (
    <div
      data-brush-preview
      aria-hidden
      className="pointer-events-none absolute top-1/2 left-1/2 -translate-1/2 rounded-full border border-accent transition-opacity duration-400"
      style={{
        width: diameter,
        height: diameter,
        opacity,
        background,
      }}
    />
  )
}
