'use client'

import { useContext, useEffect, useRef } from 'react'
import { isNil } from 'lodash-es'

import { type ClientPoint, stageTransformOf } from './mask-stage-box'
import { MaskZoomContext } from './mask-zoom'

interface MaskBrushCursorProps {
  radius: number
  displayScale: number | null
  isVisible: boolean
}

/**
 * Brush outline that follows the pointer at the brush's on-screen size.
 * Re-placed after every zoom and pan, so it never drifts off the pointer.
 */
export function MaskBrushCursor(props: MaskBrushCursorProps) {
  const { radius, displayScale, isVisible } = props
  const state = useContext(MaskZoomContext)
  const ref = useRef<HTMLDivElement>(null)
  const lastClientRef = useRef<ClientPoint | null>(null)

  useEffect(() => {
    const node = ref.current
    const parent = node?.parentElement

    if (!isVisible || isNil(displayScale) || isNil(node) || isNil(parent)) {
      return
    }

    const place = (client: ClientPoint): void => {
      const rect = parent.getBoundingClientRect()
      const fraction = stageTransformOf(rect).toFraction(client)

      if (isNil(fraction)) {
        return
      }

      node.style.left = `${String(fraction.x * (rect.width / state.scale))}px`
      node.style.top = `${String(fraction.y * (rect.height / state.scale))}px`
      node.style.opacity = '1'
    }

    const handleMove = (event: PointerEvent): void => {
      lastClientRef.current = { x: event.clientX, y: event.clientY }
      place(lastClientRef.current)
    }

    const handleLeave = (): void => {
      node.style.opacity = '0'
    }

    if (!isNil(lastClientRef.current)) {
      place(lastClientRef.current)
    }

    parent.addEventListener('pointermove', handleMove)
    parent.addEventListener('pointerleave', handleLeave)

    return () => {
      parent.removeEventListener('pointermove', handleMove)
      parent.removeEventListener('pointerleave', handleLeave)
    }
  }, [displayScale, isVisible, state])

  if (isNil(displayScale)) {
    return null
  }

  const diameter = Math.max(2, radius * 2 * displayScale)

  return (
    <div
      ref={ref}
      data-mask-brush-cursor
      aria-hidden
      className="pointer-events-none absolute z-20 rounded-full border border-accent opacity-0"
      style={{
        width: diameter,
        height: diameter,
        marginLeft: -diameter / 2,
        marginTop: -diameter / 2,
      }}
    />
  )
}
