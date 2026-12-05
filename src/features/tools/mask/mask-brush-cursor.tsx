'use client'

import { useContext, useEffect, useRef } from 'react'
import { isNil } from 'lodash-es'

import { MaskZoomContext } from './mask-zoom'

interface MaskBrushCursorProps {
  radius: number
  displayScale: number | null
  isVisible: boolean
}

/**
 * Brush outline that follows the pointer at the brush's on-screen size.
 */
export function MaskBrushCursor(props: MaskBrushCursorProps) {
  const { radius, displayScale, isVisible } = props
  const zoom = useContext(MaskZoomContext)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const node = ref.current
    const parent = node?.parentElement

    if (!isVisible || isNil(displayScale) || isNil(node) || isNil(parent)) {
      return
    }

    const handleMove = (event: PointerEvent) => {
      if (!Number.isFinite(zoom) || zoom <= 0) {
        return
      }

      const rect = parent.getBoundingClientRect()

      node.style.left = `${String((event.clientX - rect.left) / zoom)}px`
      node.style.top = `${String((event.clientY - rect.top) / zoom)}px`
      node.style.opacity = '1'
    }

    const handleLeave = () => {
      node.style.opacity = '0'
    }

    parent.addEventListener('pointermove', handleMove)
    parent.addEventListener('pointerleave', handleLeave)

    return () => {
      parent.removeEventListener('pointermove', handleMove)
      parent.removeEventListener('pointerleave', handleLeave)
    }
  }, [displayScale, isVisible, zoom])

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
