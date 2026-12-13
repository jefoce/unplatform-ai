'use client'

import { useLayoutEffect, useState } from 'react'
import { isNil } from 'lodash-es'

import { previewMaxSideOf, type PreviewRect, previewRectOf } from './blur-preview-box'

interface BlurPreviewGeometry {
  rect: PreviewRect
  maxSide: number
}

const BAR_SELECTOR = '[data-image-prompt-bar] [data-landmark="prompt-bar-shell"]'
const WORKSPACE_SELECTOR = '[data-landmark="image-workspace"]'

function measure(): BlurPreviewGeometry | null {
  const bar = document.querySelector(BAR_SELECTOR)
  const workspace = document.querySelector(WORKSPACE_SELECTOR)

  if (isNil(bar)) {
    return null
  }

  const barRect = bar.getBoundingClientRect()
  let freeTop = 0

  if (!isNil(workspace)) {
    freeTop = workspace.getBoundingClientRect().top
  }

  const rect = previewRectOf({
    barLeft: barRect.left,
    barTop: barRect.top,
    barWidth: barRect.width,
    freeTop,
  })

  return { rect, maxSide: previewMaxSideOf(rect, window.devicePixelRatio) }
}

/**
 * Bar and feed geometry for the big Blur preview, measured while it is open.
 */
export function useBlurPreviewRect(isOpen: boolean): BlurPreviewGeometry | null {
  const [geometry, setGeometry] = useState<BlurPreviewGeometry | null>(null)

  useLayoutEffect(() => {
    if (!isOpen) {
      return
    }

    const update = (): void => {
      setGeometry(measure())
    }

    update()
    window.addEventListener('resize', update)

    const bar = document.querySelector(BAR_SELECTOR)
    let observer: ResizeObserver | null = null

    if (!isNil(bar) && typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(update)
      observer.observe(bar)
    }

    return () => {
      window.removeEventListener('resize', update)
      observer?.disconnect()
    }
  }, [isOpen])

  return geometry
}
