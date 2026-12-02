import type { CSSProperties } from 'react'

interface MaskDropGhostProps {
  ghost: CSSProperties
}

/**
 * Rect-sized outline under the pointer while a media drag crosses the canvas.
 */
export function MaskDropGhost(props: MaskDropGhostProps) {
  return (
    <div
      data-mask-drop-ghost
      aria-hidden
      className="pointer-events-none absolute rounded-chip border border-accent/60"
      style={props.ghost}
    />
  )
}
