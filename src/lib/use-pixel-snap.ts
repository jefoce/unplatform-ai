'use client'

import { type RefObject, useLayoutEffect } from 'react'
import { isNil } from 'lodash-es'

interface PixelShift {
  x: number
  y: number
}

/**
 * Snaps an element's box to whole page pixels with a stable compositing layer.
 * The fractional part rides on a translate transform, cleared when the element unmounts.
 */
export function usePixelSnap<T extends HTMLElement>(
  ref: RefObject<T | null>,
  isEnabled = true,
): void {
  useLayoutEffect(() => {
    if (!isEnabled) {
      return
    }

    const node = ref.current

    if (isNil(node)) {
      return
    }

    let shift: PixelShift = { x: 0, y: 0 }

    const apply = () => {
      const rect = node.getBoundingClientRect()
      const baseLeft = rect.left - shift.x
      const baseTop = rect.top - shift.y

      const next: PixelShift = {
        x: Math.round(baseLeft) - baseLeft,
        y: Math.round(baseTop) - baseTop,
      }

      shift = next
      node.style.transform = `translate3d(${String(next.x)}px, ${String(next.y)}px, 0)`
    }

    apply()
    let observer: ResizeObserver | null = null

    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(apply)
    }

    const parent = node.parentElement

    if (!isNil(parent)) {
      observer?.observe(parent)
    }

    observer?.observe(node)
    window.addEventListener('resize', apply)

    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', apply)
      node.style.transform = ''
    }
  }, [isEnabled, ref])
}
