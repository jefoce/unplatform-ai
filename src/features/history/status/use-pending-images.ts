'use client'

import { type RefObject, useEffect, useLayoutEffect, useState } from 'react'
import { isNil } from 'lodash-es'

import { bakePendingImages, type PendingImageMap } from './pending-images'

const useIsomorphicLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect

interface PendingSize {
  width: number
  height: number
  dpr: number
}

function measurePendingSize(node: HTMLElement): PendingSize | null {
  const rect = node.getBoundingClientRect()
  const width = Math.round(rect.width)
  const height = Math.round(rect.height)

  if (width <= 0 || height <= 0) {
    return null
  }

  const ratio = window.devicePixelRatio
  const isValidRatio = Number.isFinite(ratio) && ratio > 0
  const dpr = isValidRatio ? ratio : 1

  return { width, height, dpr }
}

/**
 * Bakes the static pending layer images for the measured effect box.
 */
export function usePendingImages(ref: RefObject<HTMLDivElement | null>): PendingImageMap | null {
  const [images, setImages] = useState<PendingImageMap | null>(null)

  useIsomorphicLayoutEffect(() => {
    const node = ref.current

    if (isNil(node)) {
      return
    }

    let lastKey = ''

    const update = (): void => {
      const size = measurePendingSize(node)

      if (isNil(size)) {
        return
      }

      const key = `${String(size.width)}x${String(size.height)}@${String(size.dpr)}`

      if (key === lastKey) {
        return
      }

      const next = bakePendingImages(size)

      if (isNil(next)) {
        return
      }

      lastKey = key
      setImages(next)
    }

    update()

    if (typeof ResizeObserver === 'undefined') {
      return
    }

    const observer = new ResizeObserver(update)

    observer.observe(node)

    return () => {
      observer.disconnect()
    }
  }, [ref])

  return images
}
