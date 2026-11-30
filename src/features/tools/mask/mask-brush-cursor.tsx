'use client'

import { useEffect, useRef } from 'react'
import { isNil } from 'lodash-es'

interface MaskBrushCursorProps {
  radius: number
  displayScale: number
  isVisible: boolean
}

/**
 * Brush outline that follows the pointer at the brush's on-screen size.
 */
export function MaskBrushCursor(props: MaskBrushCursorProps) {
  const { radius, displayScale, isVisible } = props
  const ref = useRef<HTMLDivElement>(null)
  const diameter = Math.max(2, radius * 2 * displayScale)

  useEffect(() => {
    const node = ref.current
    const parent = node?.parentElement

    if (!isVisible || isNil(node) || isNil(parent)) {
      return
    }

    const handleMove = (event: PointerEvent) => {
      const rect = parent.getBoundingClientRect()
      const scale = rect.width / parent.offsetWidth

      if (!Number.isFinite(scale) || scale <= 0) {
        return
      }

      node.style.left = `${String((event.clientX - rect.left) / scale)}px`
      node.style.top = `${String((event.clientY - rect.top) / scale)}px`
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
  }, [isVisible])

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
