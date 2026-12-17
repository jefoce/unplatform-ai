'use client'

import { type RefObject, type SyntheticEvent, useEffect, useRef, useState } from 'react'
import { isNil } from 'lodash-es'

import { POSTER_WIDTHS } from '@/core/constants'
import { thumbUrl } from '@/lib/api/media-urls'
import { useMediaWidth } from '@/lib/use-media-width'
import { MediaImage } from '@/ui/MediaImage'

const STAGE_THUMB_WIDTH = 1280

interface StageImageProps {
  src: string
  mediaRef?: string
  stageSrc?: string
  alt: string
  fit: 'contain' | 'cover'
  previewSrc?: string
  onLoad?: (event: SyntheticEvent<HTMLImageElement>) => void
}

/**
 * Thumb sized for the viewer stage.
 * The original file is only requested above 100% zoom.
 */
export function stageThumbUrl(ref: string, width = STAGE_THUMB_WIDTH): string {
  return thumbUrl({ ref, w: width })
}

function devicePixelRatio(): number {
  if (typeof window === 'undefined') {
    return 1
  }

  return Math.max(window.devicePixelRatio, 1)
}

/**
 * Smallest poster bucket covering the stage in device pixels.
 * Null means the stage needs more than the largest thumb.
 */
export function stageWidthFor(stagePx: number, dpr: number): number | null {
  if (stagePx <= 0) {
    return null
  }

  const target = stagePx * Math.max(dpr, 1)

  return (
    POSTER_WIDTHS.find((width) => {
      return width >= target
    }) ?? null
  )
}

function stageThumbWidth(stagePx: number): number | null {
  return stageWidthFor(stagePx, devicePixelRatio())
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
 * Viewer image that loads the original when the fitted stage needs more
 * pixels than the largest thumb, or once the user zooms past fit.
 * No fade here: the stage swaps many items and a 150 ms fade reads as a stall.
 */
export function StageImage(props: StageImageProps) {
  const { src, mediaRef, stageSrc, alt, fit, previewSrc } = props
  const containerRef = useRef<HTMLSpanElement>(null)
  const stagePx = useMediaWidth(containerRef, '[data-zoom-layer]')
  const scale = useZoomScale(containerRef)
  const isZoomed = scale > 1

  const fittedSrc = fittedStageSrc({ mediaRef, stageSrc, src, stagePx })
  const imageSrc = isZoomed ? src : fittedSrc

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

interface FittedStageSrcParams {
  mediaRef: string | undefined
  stageSrc: string | undefined
  src: string
  stagePx: number
}

function fittedStageSrc(params: FittedStageSrcParams): string {
  const { mediaRef, stageSrc, src, stagePx } = params

  if (isNil(mediaRef)) {
    return stageSrc ?? src
  }

  if (stagePx <= 0) {
    return stageThumbUrl(mediaRef)
  }

  const width = stageThumbWidth(stagePx)

  if (isNil(width)) {
    return src
  }

  return stageThumbUrl(mediaRef, width)
}
