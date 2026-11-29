'use client'

import { type RefObject, type SyntheticEvent, useEffect, useRef, useState } from 'react'

import { thumbUrl } from '@/lib/api/media-urls'
import { MediaImage } from '@/ui/MediaImage'

export const STAGE_THUMB_WIDTH = 1280

interface StageImageProps {
  src: string
  stageSrc: string
  alt: string
  fit: 'contain' | 'cover'
  previewSrc?: string
  onLoad?: (event: SyntheticEvent<HTMLImageElement>) => void
}

/**
 * Thumb sized for the viewer stage.
 * The original file is only requested above 100% zoom.
 */
export function stageThumbUrl(ref: string): string {
  return thumbUrl({ ref, w: STAGE_THUMB_WIDTH })
}

/**
 * Reads the nearest zoom layer scale.
 * Outside a zoom layer the stage stays at its thumb.
 */
function useZoomScale(containerRef: RefObject<HTMLSpanElement | null>): number {
  const [scale, setScale] = useState(1)

  useEffect(() => {
    const node = containerRef.current?.closest('[data-zoom-content]')

    if (!(node instanceof HTMLElement)) {
      return
    }

    const read = () => {
      const value = Number(node.dataset.zoomScale)
      let next = 1

      if (Number.isFinite(value) && value > 0) {
        next = value
      }

      setScale(next)
    }

    read()

    const observer = new MutationObserver(read)

    observer.observe(node, { attributeFilter: ['data-zoom-scale'], attributes: true })

    return () => {
      observer.disconnect()
    }
  }, [containerRef])

  return scale
}

/**
 * Viewer image that loads the original only once the user zooms past fit.
 * The stage-sized thumb covers the fit view.
 * No fade here: the stage swaps many items and a 150 ms fade reads as a stall.
 */
export function StageImage(props: StageImageProps) {
  const { src, stageSrc, alt, fit, previewSrc } = props
  const containerRef = useRef<HTMLSpanElement>(null)
  const scale = useZoomScale(containerRef)
  const isZoomed = scale > 1
  const imageSrc = isZoomed ? src : stageSrc

  return (
    <span ref={containerRef} className="contents">
      <MediaImage
        src={imageSrc}
        alt={alt}
        fit={fit}
        previewSrc={previewSrc}
        shouldFadeIn={false}
        onLoad={props.onLoad}
      />
    </span>
  )
}
